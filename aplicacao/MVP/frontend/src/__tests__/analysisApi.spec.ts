import { flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { calcularFormalidadeProva, calcularSimilaridadesProva, precalcularSimilaridadesProva } from '../services/analysisApi'

const { post } = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock('axios', () => ({ default: { create: () => ({ post }) } }))

it('entrega os escores parciais antes do resultado quando um evento chega fragmentado', async () => {
  const encoder = new TextEncoder()
  let stream!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start(controller) { stream = controller } })
  const fetchMock = vi.fn().mockResolvedValue(new Response(body))
  vi.stubGlobal('fetch', fetchMock)
  try {
    const progresso = vi.fn()
    const resultado = calcularFormalidadeProva([{ texto: 'Questão' }], new AbortController().signal, progresso)
    stream.enqueue(encoder.encode('{"analis'))
    stream.enqueue(encoder.encode('adas":1,"lote":[[0,0.9]]}\n'))
    await vi.waitFor(() => expect(progresso).toHaveBeenCalledWith(1, [[0, 0.9]]))
    stream.enqueue(encoder.encode('{"escores":[0.9]}'))
    stream.close()
    await expect(resultado).resolves.toEqual([0.9])
  } finally {
    vi.unstubAllGlobals()
  }
})

it('aceita o resultado da versão da API que responde apenas com JSON', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
    new Response('{"escores":[0.9]}', { headers: { 'Content-Type': 'application/json' } })
  ))
  try {
    await expect(calcularFormalidadeProva([{ texto: 'Questão' }], new AbortController().signal, vi.fn()))
      .resolves.toEqual([0.9])
  } finally {
    vi.unstubAllGlobals()
  }
})

it('prioriza a questão aberta e aproveita o mesmo cálculo no processamento em segundo plano', async () => {
  const questoes = ['Primeira', 'Segunda', 'Terceira'].map((texto) => ({
    alternativas: [{ texto }, { texto: 'Outra alternativa' }],
  }))
  const resolvers: Array<() => void> = []
  const matriz = [[null, 0.4], [0.4, null]]
  post.mockImplementation(() => new Promise((resolve) => {
    resolvers.push(() => resolve({ data: { matriz } }))
  }))
  const controller = new AbortController()
  const fundo = precalcularSimilaridadesProva(questoes, controller.signal)
  const terceira = calcularSimilaridadesProva(questoes[2], controller.signal)

  expect(post).toHaveBeenCalledTimes(1)
  resolvers.shift()!()
  await flushPromises()
  expect(post.mock.calls[1]?.[1].alternativas[0].texto).toBe('Terceira')
  resolvers.shift()!()
  await expect(terceira).resolves.toEqual({ matriz })
  expect(post.mock.calls[2]?.[1].alternativas[0].texto).toBe('Segunda')
  resolvers.shift()!()
  await fundo
  await expect(calcularSimilaridadesProva(questoes[1], controller.signal)).resolves.toEqual({ matriz })
  expect(post).toHaveBeenCalledTimes(3)
})
