const { execFile } = require('node:child_process')
const path = require('node:path')
const { createInterface } = require('node:readline')

function registrarFormalidadeProva(app, json) {
  app.post('/api/formalidade-prova', json, (req, res) => {
    const { textos } = req.body ?? {}
    if (!Array.isArray(textos) || !textos.length || textos.some(texto => typeof texto !== 'string')) {
      return res.status(400).json({ error: 'Envie os textos das questões da prova.' })
    }

    const python = process.env.PYTHON_PATH || (process.platform === 'win32' ? 'python' : 'python3')
    const script = path.join(__dirname, '../../../codigo/analise/formalidade_prova.py')
    const transmitir = req.accepts(['application/json', 'application/x-ndjson']) === 'application/x-ndjson'
    const emitir = evento => res.write(JSON.stringify(evento) + '\n')
    const argumentos = ['-X', 'utf8', '-B', script]
    if (transmitir) argumentos.push('--progresso')

    const processo = execFile(python, argumentos, { timeout: 15 * 60_000 }, (erro, stdout) => {
      if (res.destroyed) return
      try {
        if (erro) throw erro
        const escores = JSON.parse(stdout.trim().split('\n').at(-1))
        if (transmitir) {
          emitir({ escores })
          res.end()
        } else {
          res.json({ escores })
        }
      } catch (falha) {
        console.error('Falha na análise de formalidade da prova:', falha.message)
        const error = 'Não foi possível calcular os escores de formalidade.'
        if (transmitir) {
          emitir({ error })
          res.end()
        } else {
          res.status(500).json({ error })
        }
      }
    })
    if (transmitir) {
      res.type('application/x-ndjson').set('X-Accel-Buffering', 'no').flushHeaders()
      // O carregamento do modelo pode demorar antes do primeiro lote.
      const manterConexao = setInterval(() => res.write('\n'), 15_000)
      res.once('close', () => clearInterval(manterConexao))
      const linhas = createInterface({ input: processo.stdout })
      linhas.on('line', linha => {
        // O resultado final é enviado depois que o processo termina com sucesso.
        if (!res.destroyed && linha.startsWith('{"analisadas":')) res.write(linha + '\n')
      })
    }
    res.once('close', () => {
      if (!res.writableEnded) processo.kill()
    })
    // O processo pode encerrar antes de concluir a leitura. O callback trata a falha.
    processo.stdin.on('error', () => {})
    processo.stdin.end(JSON.stringify(textos))
  })
}

module.exports = { registrarFormalidadeProva }
