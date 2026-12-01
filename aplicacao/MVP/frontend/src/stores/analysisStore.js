import { defineStore } from 'pinia'
import { ref } from 'vue'
import { TODOS_TIPOS_ANALISE } from '@/constants/analysisConfig'
import { calcularFormalidadeProva } from '@/services/analysisApi.js'

export const useAnalysisStore = defineStore('analysis', () => {
  // State
  const results = ref(null)
  // Dados levados à tela de resultados: { fileName, questions, config }.
  // `questions` é a lista JSON extraída/enriquecida; `config` guarda os inputs.
  const analysisPayload = ref(null)
  const analysisConfig = ref(null)
  const analysisHistory = ref([])
  const currentAnalysisId = ref(null)
  const formalidade = ref({ escores: [], analisadas: 0, carregando: false, erro: '' })
  let textosFormalidade = []
  let requisicaoFormalidade
  
  // NOVO: Estado persistente para arquivo e formulário
  const selectedFile = ref(null)
  const totalQuestions = ref(0)
  const formData = ref({
    analysisTypes: [...TODOS_TIPOS_ANALISE],
    hours: 0,
    minutes: 0,
    readingSpeedMode: 'default',
    customReadingSpeed: null,
    useDifficultyAnalysis: false,
    questionDifficulties: {},
    includeStudentMetrics: false,
    studentCount: 0,
    studentMetricsQuestionCount: 0,
    studentMetricsAccuracy: {},
    readingTimeAnalysis: false,
    distractorsAnalysis: false,
    estimatedReadingTime: 0
  })

  // Getters (implícitos com ref)
  const hasResults = () => results.value !== null
  const getTotalQuestions = () => results.value?.totalQuestions || 0

  // Actions
  function setResults(newResults) {
    results.value = newResults
    if (newResults?.id) {
      currentAnalysisId.value = newResults.id
      // Adicionar ao histórico
      analysisHistory.value.unshift({
        id: newResults.id,
        timestamp: new Date().toISOString(),
        config: analysisConfig.value,
        results: newResults
      })
    }
  }

  function setAnalysisConfig(config) {
    analysisConfig.value = config
  }

  function setAnalysisPayload(payload) {
    analysisPayload.value = payload
  }

  async function carregarFormalidade(questoes) {
    const textos = questoes.map(questao => questao.texto ?? '')
    if (!textos.length) return

    const mesmaProva = textos.length === textosFormalidade.length &&
      textos.every((texto, indice) => texto === textosFormalidade[indice])
    if (mesmaProva && (formalidade.value.carregando || (!formalidade.value.erro && formalidade.value.escores.length))) return

    requisicaoFormalidade?.abort()
    const requisicao = new AbortController()
    requisicaoFormalidade = requisicao
    textosFormalidade = textos
    formalidade.value = { escores: [], analisadas: 0, carregando: true, erro: '' }

    try {
      const escores = await calcularFormalidadeProva(questoes, requisicao.signal, (analisadas, lote = []) => {
        if (requisicao.signal.aborted) return
        for (const [indice, escore] of lote) {
          formalidade.value.escores[indice] = escore
        }
        formalidade.value.analisadas = analisadas
      })
      if (!requisicao.signal.aborted) formalidade.value.escores = escores
    } catch (erro) {
      if (requisicao.signal.aborted) return
      formalidade.value.erro = erro.name === 'TimeoutError'
        ? 'O cálculo da formalidade excedeu o tempo de espera.'
        : erro.message || 'Não foi possível calcular os escores de formalidade.'
    } finally {
      if (!requisicao.signal.aborted) formalidade.value.carregando = false
    }
  }

  // NOVO: Ações para persistir arquivo e formulário
  function setSelectedFile(file) {
    selectedFile.value = file
  }

  function setTotalQuestions(qty) {
    totalQuestions.value = qty
  }

  function setFormData(data) {
    formData.value = { ...formData.value, ...data }
  }

  function resetFileAndForm() {
    selectedFile.value = null
    totalQuestions.value = 0
    analysisPayload.value = null
    formData.value = {
      analysisTypes: [...TODOS_TIPOS_ANALISE],
      hours: 0,
      minutes: 0,
      readingSpeedMode: 'default',
      customReadingSpeed: null,
      useDifficultyAnalysis: false,
      questionDifficulties: {},
      includeStudentMetrics: false,
      studentCount: 0,
      studentMetricsQuestionCount: 0,
      studentMetricsAccuracy: {},
      readingTimeAnalysis: false,
      distractorsAnalysis: false,
      estimatedReadingTime: 0
    }
  }

  function clearResults() {
    results.value = null
    analysisPayload.value = null
    analysisConfig.value = null
    currentAnalysisId.value = null
  }

  function getHistoryItem(id) {
    return analysisHistory.value.find(item => item.id === id)
  }

  function deleteHistoryItem(id) {
    const index = analysisHistory.value.findIndex(item => item.id === id)
    if (index > -1) {
      analysisHistory.value.splice(index, 1)
    }
  }

  function clearHistory() {
    analysisHistory.value = []
  }

  return {
    // State
    results,
    analysisPayload,
    analysisConfig,
    analysisHistory,
    currentAnalysisId,
    formalidade,
    selectedFile,
    totalQuestions,
    formData,
    // Getters
    hasResults,
    getTotalQuestions,
    // Actions
    setResults,
    setAnalysisConfig,
    setAnalysisPayload,
    carregarFormalidade,
    setSelectedFile,
    setTotalQuestions,
    setFormData,
    resetFileAndForm,
    clearResults,
    getHistoryItem,
    deleteHistoryItem,
    clearHistory
  }
})
