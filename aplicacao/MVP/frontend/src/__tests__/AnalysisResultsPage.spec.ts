import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AnalysisResultsPage from '../views/AnalysisResultsPage.vue'
import { useAnalysisStore } from '../stores/analysisStore'
import { calcularFormalidadeProva, calcularSimilaridadesProva, precalcularSimilaridadesProva } from '../services/analysisApi.js'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('../services/analysisApi.js', () => ({
  calcularFormalidadeProva: vi.fn(),
  calcularSimilaridadesProva: vi.fn(),
  precalcularSimilaridadesProva: vi.fn(),
}))
vi.mock('../components/GraficoLeituraQuestoes.vue', () => ({ default: { template: '<div class="leitura-stub" />' } }))
vi.mock('../components/GraficoPalavrasProva.vue', () => ({ default: { template: '<div class="palavras-stub" />' } }))
vi.mock('../components/MapaCalorSpearmanProva.vue', () => ({ default: { template: '<div class="mapa-stub" />' } }))
vi.mock('../components/CorrelacaoMetadesProva.vue', () => ({ default: { template: '<div class="metades-stub" />' } }))
vi.mock('../components/CorrelacaoProvaGrafico.vue', () => ({ default: { template: '<div class="dispersao-stub" />' } }))
vi.mock('../components/AnaliseImagensProva.vue', () => ({ default: { template: '<div class="imagens-stub" />' } }))

const questao = (n: number, taxa: number | null = 50) => ({
  questao: n,
  texto: 'Texto da questão com algumas palavras para contar',
  quantidade_palavras: 10,
  tem_imagem: n % 2 === 0,
  alternativas: [{ letra: 'A', texto: 'um' }, { letra: 'B', texto: 'dois' }],
  dificuldade: 'facil',
  taxa_acerto_percentual: taxa
})

const montar = (analysisTypes: string[], questions = [{ ...questao(1), gabarito: 'B' }, questao(2)], pinia = createPinia()) => {
  setActivePinia(pinia)
  const store = useAnalysisStore()
  store.setAnalysisPayload({
    fileName: 'prova.pdf',
    textos_introdutorios: [],
    questions,
    config: { analysisTypes, hours: 1, minutes: 0, readingSpeedMode: 'default' }
  })
  return mount(AnalysisResultsPage, { global: { plugins: [pinia] } })
}

describe('AnalysisResultsPage (paginação da prova)', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
    vi.mocked(calcularSimilaridadesProva).mockReset()
    vi.mocked(precalcularSimilaridadesProva).mockReset()
    vi.mocked(calcularFormalidadeProva).mockReset()
  })

  it('reaproveita o escore da tabela na dispersão e inclui taxa de acerto de 0%', async () => {
    vi.mocked(calcularFormalidadeProva).mockResolvedValue([0.9986, 0.5, null])
    const wrapper = montar(['formality'], [
      questao(1, 0),
      questao(2, null),
      questao(3, 50)
    ])
    await flushPromises()
    expect(wrapper.get('tbody').text()).toContain('0,9986')
    expect(wrapper.findAll('tbody tr').map(linha => linha.findAll('td').map(celula => celula.text()))).toEqual([
      ['0,9986', 'Formal', '0.0%'],
      ['0,5000', 'Informal', 'Não informado'],
      ['Indisponível', 'Indisponível', '50.0%']
    ])

    await wrapper.get('.btn-avancar').trigger('click')
    expect(wrapper.findAll('.formalidade-prova circle')).toHaveLength(1)
    const ponto = wrapper.get('.formalidade-prova circle')
    expect(wrapper.get('.grafico-cabecalho .info-icon-wrapper').text()).toContain('total de estudantes')
    const detalhes = wrapper.get('details')
    expect(detalhes.attributes('open')).toBeUndefined()
    expect(detalhes.get('summary').text()).toBe('Mais informações sobre este gráfico')
    expect(detalhes.get('.correlacao-notas').text()).toContain('questão da prova enviada')
    await ponto.trigger('mouseenter')
    expect(document.body.querySelector('.tooltip-mouse')?.textContent).toBe(
      'Questão 1\nEscore de formalidade: 0,9986\nTaxa de acerto: 0%'
    )
    await ponto.trigger('mouseleave')
    expect(document.body.querySelector('.tooltip-mouse')).toBeNull()
    await ponto.trigger('focus')
    expect(document.body.querySelector('.tooltip-mouse')).not.toBeNull()
    await ponto.trigger('keydown', { key: 'Escape' })
    expect(document.body.querySelector('.tooltip-mouse')).toBeNull()
    expect(calcularFormalidadeProva).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('inicia a formalidade em segundo plano antes de abrir a tabela', async () => {
    let concluir!: (escores: number[]) => void
    vi.mocked(calcularFormalidadeProva).mockImplementation((_questoes, _signal, progresso) => {
      progresso(1, [[0, 0.9986]])
      return new Promise(resolve => { concluir = resolve })
    })
    const wrapper = montar(['reading-time', 'formality'])
    expect(wrapper.get('.titulo-bloco-analise').text()).toBe('Análise do Tempo de Prova')
    expect(calcularFormalidadeProva).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.formalidade-prova').exists()).toBe(false)

    await wrapper.get('.btn-avancar').trigger('click')
    await wrapper.get('.btn-avancar').trigger('click')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.get('tbody').text()).toContain('0,9986')
    expect(wrapper.get('.contagem-carregamento').text()).toBe('1 de 2 questões analisadas')
    expect(calcularFormalidadeProva).toHaveBeenCalledTimes(1)
    concluir([0.9986, 0.995])
    await flushPromises()
    wrapper.unmount()
  })

  it('continua o cálculo ao sair e reaproveita o progresso e o resultado ao voltar', async () => {
    let concluir!: (escores: number[]) => void
    let atualizarProgresso!: (analisadas: number, lote: [number, number | null][]) => void
    vi.mocked(calcularFormalidadeProva).mockImplementation((_questoes, _signal, progresso) => {
      atualizarProgresso = progresso
      return new Promise(resolve => { concluir = resolve })
    })
    const pinia = createPinia()
    const questoes = [questao(1), questao(2)]
    let wrapper = montar(['formality'], questoes, pinia)
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0')
    wrapper.unmount()

    atualizarProgresso(1, [[1, 0.995]])
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      wrapper = montar(['formality'], questoes, pinia)
      expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('1')
      expect(wrapper.get('.contagem-carregamento').text()).toBe('1 de 2 questões analisadas')
      expect(wrapper.findAll('tbody th').map(celula => celula.text())).toEqual(['Q2'])
      expect(wrapper.get('tbody').text()).toContain('0,9950')
      await wrapper.get('.btn-avancar').trigger('click')
      expect(wrapper.findAll('.desempenho-svg circle')).toHaveLength(1)
      expect(wrapper.get('.desempenho-svg circle').attributes('aria-label')).toContain('Questão 2')
      await wrapper.get('.btn-navegacao:not(.btn-avancar)').trigger('click')
      vi.advanceTimersByTime(14_999)
      await wrapper.vm.$nextTick()
      expect(wrapper.find('.sugestao-filtro').exists()).toBe(false)
      vi.advanceTimersByTime(1)
      await wrapper.vm.$nextTick()
      expect(wrapper.get('.sugestao-filtro').text()).toContain('desmarque Análise do Formalismo')
    } finally {
      vi.useRealTimers()
    }
    concluir([0.9986, 0.995])
    await flushPromises()
    expect(wrapper.find('.sugestao-filtro').exists()).toBe(false)
    expect(wrapper.get('tbody').text()).toContain('0,9986')
    wrapper.unmount()

    wrapper = montar(['formality'], questoes.map(questao => ({ ...questao, taxa_acerto_percentual: 10 })), pinia)
    expect(wrapper.get('tbody').text()).toContain('0,9986')
    expect(calcularFormalidadeProva).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('aplica filtros separados na tabela e no gráfico de formalidade', async () => {
    vi.mocked(calcularFormalidadeProva).mockResolvedValue([0.9, 0.5, 0.8])
    const wrapper = montar(['formality'], [
      { ...questao(1, 25), dificuldade: 'facil' },
      { ...questao(2, 75), dificuldade: 'medio' },
      { ...questao(3, null), dificuldade: 'dificil' }
    ])
    await flushPromises()

    const abrirFiltro = () => wrapper.get('.formalidade-prova .filter-wrapper .filter-btn').trigger('click')
    const selecionar = (grupo: string, valor: string) =>
      wrapper.get(`input[name="formalidade-prova-${grupo}"][value="${valor}"]`).setValue(true)
    const aplicar = () => wrapper.get('.formalidade-prova .filter-aplicar').trigger('click')

    await abrirFiltro()
    expect(wrapper.get('.formalidade-prova .filter-menu').text()).not.toContain('PRESENÇA DE IMAGEM')
    await selecionar('classe', 'formal')
    await selecionar('dificuldade', 'dificil')
    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
    await aplicar()
    expect(wrapper.findAll('tbody th').map(celula => celula.text())).toEqual(['Q3'])

    await wrapper.get('.btn-avancar').trigger('click')
    expect(wrapper.findAll('.desempenho-svg circle')).toHaveLength(2)
    await abrirFiltro()
    await selecionar('acertos', 'media')
    await aplicar()
    expect(wrapper.findAll('.desempenho-svg circle')).toHaveLength(1)
    expect(wrapper.get('.desempenho-svg circle').attributes('aria-label')).toContain('Questão 2')

    await abrirFiltro()
    await wrapper.get('.formalidade-prova .filter-limpar').trigger('click')
    await aplicar()
    expect(wrapper.findAll('.desempenho-svg circle')).toHaveLength(2)

    await wrapper.get('.btn-navegacao:not(.btn-avancar)').trigger('click')
    expect(wrapper.findAll('tbody th').map(celula => celula.text())).toEqual(['Q3'])
    expect(calcularFormalidadeProva).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('exibe a tabela sem acertos e mostra apenas o aviso na etapa da dispersão', async () => {
    vi.mocked(calcularFormalidadeProva).mockResolvedValue([0.9986])
    const wrapper = montar(['formality'], [questao(1, null)])
    await flushPromises()
    expect(wrapper.get('tbody').text()).toContain('0,9986')
    await wrapper.get('.btn-avancar').trigger('click')
    expect(wrapper.get('.correlacao-status[role="note"]').text()).toContain('informe os acertos por questão')
    expect(wrapper.find('.formalidade-prova').exists()).toBe(false)
    expect(calcularFormalidadeProva).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('amplia o trecho central, mantém os extremos e marca as mudanças de escala', async () => {
    const questoes = Array.from({ length: 20 }, (_, indice) => questao(indice + 1))
    vi.mocked(calcularFormalidadeProva).mockResolvedValue([0, ...Array(18).fill(0.9986), 1])
    const wrapper = montar(['formality'], questoes)
    await flushPromises()
    await wrapper.get('.btn-avancar').trigger('click')

    const grafico = wrapper.get('.desempenho-svg')
    const pontos = () => grafico.findAll('circle')
    const linhasTracejadas = () => grafico.findAll('line[stroke-dasharray="5 4"]')
    expect(linhasTracejadas()).toHaveLength(0)
    const posicaoOriginal = pontos()[1].attributes('cy')

    const ampliar = wrapper.get('.ampliar-formalidade input')
    await ampliar.setValue(true)
    expect(linhasTracejadas().map(linha => linha.attributes('y1'))).toEqual(['280', '95'])
    expect(pontos()).toHaveLength(20)
    expect(pontos()[0].attributes('cy')).toBe('335')
    expect(pontos()[19].attributes('cy')).toBe('40')
    expect(pontos()[1].attributes('cy')).not.toBe(posicaoOriginal)

    await ampliar.setValue(false)
    expect(linhasTracejadas()).toHaveLength(0)
    expect(pontos()[1].attributes('cy')).toBe(posicaoOriginal)
    wrapper.unmount()
  })

  it('mostra um gráfico por vez, com título e contador x/y', async () => {
    const wrapper = montar(['reading-time', 'word-count', 'distractors'])
    await flushPromises()

    const titulo = () => wrapper.find('.titulo-bloco-analise').text()
    const contador = () => wrapper.find('.contador-grafico').text()

    expect(titulo()).toBe('Análise do Tempo de Prova')
    await vi.waitFor(() => {
      expect(precalcularSimilaridadesProva).toHaveBeenCalledWith(
        [{ ...questao(1), gabarito: 'B' }, questao(2)], expect.any(AbortSignal),
      )
    })
    expect(contador()).toBe('1/2')
    expect(wrapper.find('.btn-navegacao').text()).toContain('Avançar')
    expect(wrapper.findAll('.btn-navegacao').some((b) => b.text().includes('Voltar'))).toBe(false)

    await wrapper.find('.btn-avancar').trigger('click')
    expect(titulo()).toBe('Análise do Tempo de Prova')
    expect(contador()).toBe('2/2')
    expect(wrapper.find('.leitura-stub').exists()).toBe(true)

    await wrapper.find('.btn-avancar').trigger('click')
    expect(titulo()).toBe('Análise do Tamanho das Questões')
    expect(contador()).toBe('1/4')
    expect(wrapper.find('.palavras-stub').exists()).toBe(true)
    expect(vi.mocked(precalcularSimilaridadesProva).mock.calls[0]?.[1].aborted).toBe(false)
    wrapper.unmount()
    expect(vi.mocked(precalcularSimilaridadesProva).mock.calls[0]?.[1].aborted).toBe(true)
  })

  it('mostra a matriz por questão e destaca a resposta quando há gabarito', async () => {
    vi.mocked(calcularSimilaridadesProva)
      .mockResolvedValueOnce({ matriz: [[null, -0.125], [-0.125, null]] })
      .mockResolvedValueOnce({ matriz: [[null, 0.625], [0.625, null]] })
      .mockResolvedValueOnce({ matriz: [[null, -0.125], [-0.125, null]] })
    const wrapper = montar(['distractors'])
    expect(wrapper.get('[role="status"]').text()).toContain('similaridade semântica')
    await flushPromises()

    expect(calcularSimilaridadesProva).toHaveBeenCalledTimes(1)
    expect(calcularSimilaridadesProva).toHaveBeenCalledWith(
      { ...questao(1), gabarito: 'B' }, expect.any(AbortSignal),
    )
    expect(wrapper.find('.titulo-bloco-analise').text()).toBe('Análise de Distratores')
    expect(wrapper.get('.contador-grafico').text()).toBe('1/1')
    const matriz = wrapper.get('.grafico-matriz')
    expect(matriz.findAll('g[tabindex] text').map((celula) => celula.text())).toEqual(['—', '-0,125', '-0,125', '—'])
    expect(matriz.findAll('text').filter((texto) => texto.text() === 'B ✓')).toHaveLength(2)
    expect(wrapper.get('[aria-label="Questão anterior"]').attributes('disabled')).toBeDefined()

    await wrapper.get('[aria-label="Próxima questão"]').trigger('click')
    await flushPromises()
    expect(calcularSimilaridadesProva).toHaveBeenLastCalledWith(questao(2), expect.any(AbortSignal))
    expect(wrapper.get('.questao-info').text()).toBe('Questão 2')
    expect(wrapper.get('.grafico-matriz').text()).toContain('0,625')
    expect(wrapper.get('.grafico-matriz').text()).not.toContain('✓')
    expect(wrapper.get('[aria-label="Próxima questão"]').attributes('disabled')).toBeDefined()

    await wrapper.get('.paginacao-questoes input').setValue('Q1')
    await flushPromises()
    expect(wrapper.get('.questao-info strong').text()).toBe('Questão 1')
  })

  it('permite repetir o cálculo sem apresentar uma matriz substituta se o modelo falhar', async () => {
    vi.mocked(calcularSimilaridadesProva)
      .mockRejectedValueOnce(new Error('Modelo indisponível'))
      .mockResolvedValueOnce({ matriz: [[null, 0.5], [0.5, null]] })
    const wrapper = montar(['distractors'])
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBe('Modelo indisponível')
    expect(wrapper.find('.grafico-matriz').exists()).toBe(false)
    await wrapper.findAll('button').find((botao) => botao.text() === 'Tentar novamente')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('.grafico-matriz').text()).toContain('0,500')
  })

  it('mantém a navegação durante o cálculo e informa questões excluídas', async () => {
    let concluirPrimeira!: (resultado: { matriz: (number | null)[][] }) => void
    vi.mocked(calcularSimilaridadesProva)
      .mockImplementationOnce(() => new Promise((resolver) => { concluirPrimeira = resolver }))
      .mockResolvedValueOnce({ exclusao: 'numerica' })
    const wrapper = montar(['distractors'])

    await wrapper.get('[aria-label="Próxima questão"]').trigger('click')
    await flushPromises()
    expect(vi.mocked(calcularSimilaridadesProva).mock.calls[0]?.[1]?.aborted).toBe(true)
    expect(wrapper.get('[role="status"]').text()).toContain('alternativas numéricas')
    concluirPrimeira({ matriz: [[null, 0.5], [0.5, null]] })
    await flushPromises()
    expect(wrapper.find('.grafico-matriz').exists()).toBe(false)
    expect(wrapper.get('[aria-label="Questão anterior"]').exists()).toBe(true)
  })

  it('sugere o filtro apenas quando a matriz demora a carregar', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let concluir!: (resultado: { matriz: (number | null)[][] }) => void
    vi.mocked(calcularSimilaridadesProva).mockImplementationOnce(
      () => new Promise((resolver) => { concluir = resolver }),
    )
    const wrapper = montar(['distractors'])
    try {
      expect(wrapper.find('[role="progressbar"]').exists()).toBe(true)
      await vi.advanceTimersByTimeAsync(14_999)
      expect(wrapper.find('.sugestao-filtro').exists()).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(wrapper.get('.sugestao-filtro').text()).toContain('desmarque Análise de Distratores')

      concluir({ matriz: [[null, 0.5], [0.5, null]] })
      await flushPromises()
      expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
      expect(wrapper.find('.sugestao-filtro').exists()).toBe(false)
      expect(wrapper.find('.grafico-matriz').exists()).toBe(true)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })
})
