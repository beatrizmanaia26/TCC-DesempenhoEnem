<template>
  <div>
    <h3>Similaridade entre as alternativas</h3>
    <p v-if="!questao">Nenhuma questão foi encontrada na prova.</p>
    <template v-else>
      <p class="questao-info" aria-live="polite">
        <strong>Questão {{ questao.questao ?? indice + 1 }}</strong>
        <template v-if="correta">
          <br />
          <small>Gabarito {{ correta }}</small>
        </template>
      </p>
      <MatrizSimilaridadeAlternativas
        :letras="letras"
        :valor-comparacao="valorComparacao"
        :dica-comparacao="dicaComparacao"
        :gabarito="correta ?? ''"
        :indice="indice"
        :total="questoes.length"
        @ir-para-indice="irParaIndice"
        @ir-para-questao="irParaQuestao"
      >
        <template v-if="!matriz" #conteudo>
          <div v-if="carregando" class="carregamento">
            <p role="status">Calculando a similaridade semântica desta questão…</p>
            <div class="barra-carregamento" role="progressbar" aria-label="Carregamento da matriz de similaridade">
              <span aria-hidden="true"></span>
            </div>
            <p v-if="carregamentoDemorado" class="nota sugestao-filtro" role="status">
              Se quiser continuar com os outros gráficos, abra <strong>Filtro</strong>,
              desmarque <strong>Análise de Distratores</strong> e clique em <strong>Aplicar</strong>.
            </p>
          </div>
          <div v-else-if="erro">
            <p role="alert">{{ erro }}</p>
            <button type="button" @click="tentativa++">Tentar novamente</button>
          </div>
          <p v-else-if="exclusao" role="status">{{ mensagensExclusao[exclusao] }}</p>
        </template>
      </MatrizSimilaridadeAlternativas>
      <p v-if="matriz" class="nota">
        Similaridade semântica com o mesmo modelo da análise dos ENEMs.
      </p>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { calcularSimilaridadesProva } from '@/services/analysisApi.js'
import MatrizSimilaridadeAlternativas from './MatrizSimilaridadeAlternativas.vue'

const props = defineProps({
  questoes: { type: Array, required: true },
})
const indice = ref(0)
const questao = computed(() => props.questoes[indice.value])
const matriz = ref(null)
const exclusao = ref('')
const tentativa = ref(0)
const carregando = ref(false)
const carregamentoDemorado = ref(false)
const LIMITE_ESPERA_MS = 15_000
const erro = ref('')
const mensagensExclusao = {
  grafica: 'Questão excluída da similaridade por conter alternativas gráficas.',
  numerica: 'Questão excluída da similaridade por conter alternativas numéricas.',
  'texto-incompleto': 'Questão excluída da similaridade por falta de texto nas alternativas.',
}
const formatar = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 3,
  minimumFractionDigits: 3,
})

const alternativas = computed(() => questao.value?.alternativas ?? [])
const letras = computed(() => alternativas.value.map(({ letra }) => letra))
const correta = computed(() => {
  const letra = String(questao.value?.gabarito ?? '')
    .trim()
    .toUpperCase()
  return letras.value.includes(letra) ? letra : null
})

function valorComparacao(_a, _b, linha, coluna) {
  return matriz.value?.[linha]?.[coluna] ?? null
}

function dicaComparacao(a, b, valor, diagonal) {
  if (diagonal) return `${a}: mesma alternativa`

  const resultado = valor === null ? 'Sem texto comparável' : formatar.format(valor)
  const envolveCorreta = a === correta.value || b === correta.value
  return `${a} × ${b}: ${resultado}${envolveCorreta ? ' · Comparação com a correta' : ''}`
}

watch([questao, tentativa], async ([atual], _anterior, onCleanup) => {
  erro.value = ''
  matriz.value = null
  exclusao.value = ''
  carregamentoDemorado.value = false
  carregando.value = Boolean(atual)
  if (!atual) return

  const requisicao = new AbortController()
  const aviso = setTimeout(() => { carregamentoDemorado.value = true }, LIMITE_ESPERA_MS)
  onCleanup(() => {
    requisicao.abort()
    clearTimeout(aviso)
  })

  try {
    const resultado = await calcularSimilaridadesProva(atual, requisicao.signal)
    if (!requisicao.signal.aborted) {
      matriz.value = resultado.matriz ?? null
      exclusao.value = resultado.exclusao ?? ''
    }
  } catch (falha) {
    if (!requisicao.signal.aborted) erro.value = falha.message
  } finally {
    clearTimeout(aviso)
    if (!requisicao.signal.aborted) carregando.value = false
  }
}, { immediate: true })

watch(() => props.questoes, () => { indice.value = 0 })

function irParaIndice(novoIndice) {
  if (novoIndice >= 0 && novoIndice < props.questoes.length) indice.value = novoIndice
}

function irParaQuestao(evento) {
  const campo = evento.target
  const entrada = campo.value.trim()
  const numeroOriginal = /^q(\d+)$/i.exec(entrada)
  if (
    numeroOriginal &&
    Number(questao.value.questao ?? indice.value + 1) !== Number(numeroOriginal[1])
  ) {
    irParaIndice(
      props.questoes.findIndex(
        (item, i) => Number(item.questao ?? i + 1) === Number(numeroOriginal[1]),
      ),
    )
  } else if (/^\d+$/.test(entrada)) {
    irParaIndice(Number(entrada) - 1)
  }
  campo.value = String(indice.value + 1)
}
</script>

<style scoped>
.questao-info {
  font-size: 1.25rem;
  font-weight: 600;
  color: #24364b;
}
.nota {
  font-size: 0.88rem;
  line-height: 1.5;
  color: #536273;
}
.carregamento {
  max-width: 40rem;
  margin: 1.5rem auto;
  color: #24364b;
  font-size: 0.95rem;
}
.carregamento p {
  margin: 0;
}
.barra-carregamento {
  height: 8px;
  margin-top: 1rem;
  overflow: hidden;
  border-radius: 10px;
  background: #e0e0e0;
}
.barra-carregamento span {
  display: block;
  width: 40%;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #0070c0, #10b981);
  animation: avancar-carregamento 1.5s ease-in-out infinite;
}
.carregamento .sugestao-filtro {
  margin-top: 0.75rem;
}
@keyframes avancar-carregamento {
  from { transform: translateX(-100%); }
  to { transform: translateX(250%); }
}
@media (prefers-reduced-motion: reduce) {
  .barra-carregamento span {
    animation: none;
  }
}
</style>
