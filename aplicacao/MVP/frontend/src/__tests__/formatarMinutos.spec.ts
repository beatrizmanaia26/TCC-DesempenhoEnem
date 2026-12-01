import { describe, it, expect } from 'vitest'
import { formatarMinutos } from '../constants/analysisConfig.js'

describe('formatarMinutos', () => {
  it('converte a parte decimal em segundos, e não em centésimos de minuto', () => {
    expect(formatarMinutos(3.86)).toBe('3 min 52 s')
    expect(formatarMinutos(0.09)).toBe('5 s')
    expect(formatarMinutos(56.05)).toBe('56 min 3 s')
  })

  it('omite a parte que é zero', () => {
    expect(formatarMinutos(5)).toBe('5 min')
    expect(formatarMinutos(0)).toBe('0 s')
  })
})
