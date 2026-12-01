<template>
  <p v-if="grafico && !temTaxas" class="correlacao-status" role="note">
    Na página anterior, informe os acertos por questão em “Deseja incluir métricas reais dos estudantes?” para ver este gráfico.
  </p>
  <section v-else class="formalidade-prova" :class="grafico ? 'formalidade' : 'tabela-questoes'">
    <div class="grafico-cabecalho">
      <h3>{{ grafico ? 'Formalidade × Taxa de Acerto' : 'Escore de Formalidade por Questão' }}</h3>
      <InfoIcon
        v-if="grafico"
        :largura="360"
        tooltip="Cada ponto representa uma questão. No eixo horizontal, a taxa de acerto é o número de acertos dividido pelo total de estudantes, em porcentagem. No eixo vertical, o escore de 0 a 1 indica a formalidade do texto extraído segundo o modelo XLM-RoBERTa. A ampliação muda a escala vertical e preserva os valores dos pontos."
      />
      <InfoIcon
        v-else
        :largura="360"
        tooltip="Questão é o número na prova enviada. O escore de formalidade vai de 0 a 1 e é estimado pelo modelo XLM-RoBERTa a partir do texto extraído. A classificação é Formal acima de 0,5 e Informal até 0,5. A taxa de acerto é a porcentagem de estudantes que acertaram, calculada com os dados do formulário. Quando faltam dados de acerto, aparece “Não informado”."
      />
      <div v-if="escores.length" class="filter-wrapper" @keydown.esc="mostrarFiltro = false">
        <button type="button" class="filter-btn" :aria-expanded="mostrarFiltro" @click="alternarFiltro">
          <FilterIcon />
          Filtro
        </button>
        <div v-if="mostrarFiltro" class="filter-menu">
          <fieldset v-for="grupo in gruposFiltro" :key="grupo.chave" class="filter-secao">
            <legend>{{ grupo.titulo }}</legend>
            <div class="filter-lista">
              <label v-for="opcao in grupo.opcoes" :key="opcao.valor" class="filter-option">
                <input v-model="rascunho[grupo.chave]" type="radio" :name="`formalidade-prova-${grupo.chave}`" :value="opcao.valor" />
                {{ opcao.rotulo }}
              </label>
            </div>
          </fieldset>
          <div class="filter-rodape">
            <button type="button" class="filter-limpar" @click="rascunho = { ...filtrosPadrao }">Limpar</button>
            <button type="button" class="filter-aplicar" @click="aplicarFiltros">Aplicar</button>
          </div>
        </div>
      </div>
    </div>

    <p v-if="grafico" class="grafico-subtitulo">
      Cada ponto compara o escore de formalidade de uma questão da prova enviada com a porcentagem de estudantes que a acertaram, calculada a partir dos dados informados no formulário.
    </p>

    <div v-if="carregando" class="carregamento">
      <p>{{ analisadas ? 'Calculando os escores de formalidade…' : 'Preparando a análise de formalidade…' }}</p>
      <div
        class="barra-carregamento"
        role="progressbar"
        aria-label="Cálculo dos escores de formalidade"
        :aria-valuenow="analisadas"
        :aria-valuemax="questoes.length"
      >
        <span aria-hidden="true"></span>
      </div>
      <p class="contagem-carregamento" role="status">{{ analisadas }} de {{ questoes.length }} questões analisadas</p>
      <p v-if="carregamentoDemorado" class="sugestao-filtro" role="status">
        Se quiser continuar com os outros gráficos, abra <strong>Filtro</strong>,
        desmarque <strong>Análise do Formalismo</strong> e clique em <strong>Aplicar</strong>.
      </p>
    </div>
    <div v-else-if="erro" class="aviso">
      <p role="alert">{{ erro }}</p>
      <button type="button" @click="$emit('tentar-novamente')">Tentar novamente</button>
    </div>
    <template v-if="!grafico && (escores.length || (!carregando && !erro))">
      <p class="grafico-subtitulo">É estimada a formalidade do texto extraído de cada questão em uma escala de 0 a 1, sendo 0 muito informal e 1 muito formal.</p>
      <p v-if="!linhasFiltradas.length && !carregando && !erro" class="aviso" role="status">Nenhuma questão corresponde aos filtros selecionados.</p>
      <div v-if="linhasFiltradas.length" class="tabela-rolagem">
        <table class="questoes-tabela">
          <thead>
            <tr>
              <th scope="col">Questão</th>
              <th scope="col">Escore de formalidade</th>
              <th scope="col">Classificação</th>
              <th scope="col">Acertos</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="linha in linhasFiltradas" :key="linha.indice">
              <th scope="row">Q{{ linha.questao }}</th>
              <td>{{ linha.escore === null ? 'Indisponível' : formatarEscore(linha.escore) }}</td>
              <td><span class="tabela-selo" :class="linha.classe">{{ rotulosClasse[linha.classe] }}</span></td>
              <td>{{ linha.taxa === null ? 'Não informado' : `${formatarPercentual(linha.taxa)}%` }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <p v-else-if="grafico && !pontos.length && !carregando && !erro" class="aviso" role="note">
      {{ temPares ? 'Nenhuma questão corresponde aos filtros selecionados.' : 'Nenhuma questão tem escore de formalidade e taxa de acerto disponíveis.' }}
    </p>
    <template v-else-if="grafico && pontos.length">
      <label class="ampliar-formalidade">
        <input v-model="ampliar" type="checkbox" />
        Ampliar escala de formalidade
      </label>
      <p v-if="ampliar && mudancasEscala.length" class="nota-correlacao" role="status">
        As linhas tracejadas marcam a mudança de escala. O trecho central é ampliado e os extremos são comprimidos.
      </p>
      <div class="rolagem">
        <svg class="desempenho-svg" viewBox="0 0 800 410" role="img" aria-label="Dispersão de formalidade por taxa de acerto">
          <text x="10" y="20">Escore de formalidade</text>
          <g v-for="marca in marcasY" :key="marca">
            <line
              x1="65"
              x2="775"
              :y1="y(marca)"
              :y2="y(marca)"
              :stroke="mudancasEscala.includes(marca) ? '#64748b' : '#dce4ed'"
              :stroke-dasharray="mudancasEscala.includes(marca) ? '5 4' : undefined"
            />
            <text x="56" :y="y(marca) + 4" text-anchor="end">{{ marca.toLocaleString('pt-BR', { maximumFractionDigits: 5 }) }}</text>
          </g>
          <g v-for="marca in marcasX" :key="marca">
            <line :x1="x(marca)" :x2="x(marca)" y1="40" y2="335" stroke="#edf1f5" />
            <text :x="x(marca)" y="357" text-anchor="middle">{{ marca }}%</text>
          </g>
          <circle
            v-for="ponto in pontos"
            :key="ponto.indice"
            :cx="x(ponto.taxa)"
            :cy="y(ponto.escore)"
            r="5"
            fill-opacity="0.65"
            :fill="ponto.classe === 'formal' ? '#0070c0' : '#be3654'"
            stroke="white"
            stroke-width="0.6"
            tabindex="0"
            role="img"
            :aria-label="dicaPonto(ponto)"
            @mouseenter="mostrarDica($event, dicaPonto(ponto))"
            @mousemove="moverDica"
            @mouseleave="ocultarDica"
            @focus="mostrarDica($event, dicaPonto(ponto))"
            @blur="ocultarDica"
            @keydown.esc="ocultarDica"
          />
          <text x="420" y="395" text-anchor="middle">Taxa de acerto (%)</text>
        </svg>
      </div>
      <p>{{ pontos.length }} {{ pontos.length === 1 ? 'questão com dados válidos' : 'questões com dados válidos' }}. Pontos coincidentes podem se sobrepor.</p>
      <div class="legenda-questoes">
        <span><i class="formal" aria-hidden="true"></i> Formal (&gt; 0,5)</span>
        <span><i class="informal" aria-hidden="true"></i> Informal (≤ 0,5)</span>
      </div>
      <details>
        <summary class="filter-btn">Mais informações sobre este gráfico</summary>
        <ul class="correlacao-notas">
          <li>Cada ponto representa uma questão da prova enviada. Quanto mais à direita, maior a porcentagem de estudantes que acertaram. Quanto mais acima, mais formal o modelo XLM-RoBERTa considerou o texto extraído.</li>
          <li>A taxa de acerto usa o número de acertos por questão e o total de estudantes informados no formulário. O gráfico inclui apenas questões com taxa de acerto e escore de formalidade disponíveis.</li>
          <li>Passe o mouse sobre um ponto ou selecione-o com Tab para consultar o número da questão, o escore de formalidade e a taxa de acerto.</li>
          <li>Ao ampliar a escala de formalidade, os escores próximos ficam mais espaçados e todos os pontos continuam visíveis. As linhas tracejadas indicam onde a escala muda. A mesma distância vertical pode representar diferenças de escore distintas em cada trecho.</li>
          <li>Use o gráfico para observar se questões com escores semelhantes também tiveram taxas de acerto parecidas. Para avaliar se a formalidade influenciou os acertos, seria preciso considerar outros fatores, como o conteúdo e a dificuldade das questões.</li>
        </ul>
      </details>
    </template>
  </section>
  <Teleport to="body">
    <div
      v-if="flutuante.visivel"
      :id="tooltipId"
      ref="tooltipElemento"
      class="tooltip-mouse"
      role="tooltip"
      :style="{ left: flutuante.x + 'px', top: flutuante.y + 'px' }"
    >{{ flutuante.texto }}</div>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import FilterIcon from '@/components/icons/FilterIcon.vue'
import InfoIcon from '@/components/icons/InfoIcon.vue'
import { formatarPercentual } from '@/constants/analysisConfig'
import { aplicarMetrica } from '@/services/filtrosAnalise.js'
import { useDicaGrafico } from './useDicaGrafico.js'

const props = defineProps({
  grafico: Boolean,
  questoes: { type: Array, required: true },
  escores: { type: Array, required: true },
  carregando: Boolean,
  analisadas: { type: Number, default: 0 },
  erro: { type: String, default: '' }
})
defineEmits(['tentar-novamente'])

const carregamentoDemorado = ref(false)
const LIMITE_ESPERA_MS = 15_000

watch(() => props.carregando, (carregando, _anterior, onCleanup) => {
  carregamentoDemorado.value = false
  if (!carregando) return

  const aviso = setTimeout(() => { carregamentoDemorado.value = true }, LIMITE_ESPERA_MS)
  onCleanup(() => clearTimeout(aviso))
}, { immediate: true })

const ampliar = ref(false)
const filtrosPadrao = { classe: 'todas', dificuldade: 'todas', acertos: 'padrao' }
const filtrosTabela = ref({ ...filtrosPadrao })
const filtrosGrafico = ref({ ...filtrosPadrao })
const filtros = computed(() => props.grafico ? filtrosGrafico.value : filtrosTabela.value)
const rascunho = ref({ ...filtrosPadrao })
const mostrarFiltro = ref(false)

function alternarFiltro() {
  if (!mostrarFiltro.value) rascunho.value = { ...filtros.value }
  mostrarFiltro.value = !mostrarFiltro.value
}

function aplicarFiltros() {
  const destino = props.grafico ? filtrosGrafico : filtrosTabela
  destino.value = { ...rascunho.value }
  mostrarFiltro.value = false
}

const opcoesClasse = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'formal', rotulo: 'Formal (> 0,5)' },
  { valor: 'informal', rotulo: 'Informal (≤ 0,5)' },
  { valor: 'sem_escore', rotulo: 'Sem escore' }
]
const rotulosClasse = { formal: 'Formal', informal: 'Informal', sem_escore: 'Indisponível' }
const niveisDificuldade = [
  { valor: 'facil', rotulo: 'Fácil' },
  { valor: 'medio', rotulo: 'Médio' },
  { valor: 'dificil', rotulo: 'Difícil' }
]
const opcoesAcertos = [
  { valor: 'padrao', rotulo: 'Ordem da prova' },
  { valor: 'menor', rotulo: 'Menor percentual' },
  { valor: 'maior', rotulo: 'Maior percentual' },
  { valor: 'media', rotulo: 'Acima da média' },
  { valor: 'abaixo', rotulo: 'Abaixo da média' },
  { valor: 'outlier', rotulo: 'Outliers' },
  { valor: 'desvio', rotulo: 'Fora do desvio padrão' }
]
const { tooltipId, tooltipElemento, flutuante, mostrarDica, moverDica, ocultarDica } = useDicaGrafico()
const marcasX = [0, 25, 50, 75, 100]
const formatoEscore = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })
const formatarEscore = valor => formatoEscore.format(valor)
const dicaPonto = ponto => `Questão ${ponto.questao} · Escore de formalidade: ${formatarEscore(ponto.escore)} · Taxa de acerto: ${ponto.taxa.toLocaleString('pt-BR')}%`

function numeroValido(valor, maximo) {
  if (valor == null || valor === '') return null
  const numero = Number(valor)
  return Number.isFinite(numero) && numero >= 0 && numero <= maximo ? numero : null
}

const linhas = computed(() => props.questoes.map((questao, indice) => {
  const escore = numeroValido(props.escores[indice], 1)
  return {
    indice,
    questao: questao.questao ?? indice + 1,
    escore,
    processada: props.escores[indice] !== undefined,
    classe: escore === null ? 'sem_escore' : escore > 0.5 ? 'formal' : 'informal',
    taxa: numeroValido(questao.taxa_acerto_percentual, 100),
    dificuldade: niveisDificuldade.find(nivel => nivel.valor === questao.dificuldade)?.valor ?? 'sem_nivel'
  }
}))
const temTaxas = computed(() => linhas.value.some(linha => linha.taxa !== null))
const temPares = computed(() => linhas.value.some(linha => linha.escore !== null && linha.taxa !== null))
const gruposFiltro = computed(() => {
  const grupos = [{
    chave: 'classe',
    titulo: 'FORMALIDADE',
    opcoes: props.grafico ? opcoesClasse.filter(opcao => opcao.valor !== 'sem_escore') : opcoesClasse
  }]
  const niveisPresentes = niveisDificuldade.filter(nivel => linhas.value.some(linha => linha.dificuldade === nivel.valor))
  if (niveisPresentes.length) {
    const opcoes = [{ valor: 'todas', rotulo: 'Todas' }, ...niveisPresentes]
    if (linhas.value.some(linha => linha.dificuldade === 'sem_nivel')) opcoes.push({ valor: 'sem_nivel', rotulo: 'Sem nível' })
    grupos.push({ chave: 'dificuldade', titulo: 'DIFICULDADE', opcoes })
  }
  if (temTaxas.value) grupos.push({ chave: 'acertos', titulo: 'MÉTRICA DE ACERTOS', opcoes: opcoesAcertos })
  return grupos
})
const linhasFiltradas = computed(() => {
  const { classe, dificuldade, acertos } = filtros.value
  const filtradas = linhas.value.filter(linha => {
    if (!linha.processada && (props.carregando || props.erro)) return false
    if (props.grafico && (linha.escore === null || linha.taxa === null)) return false
    return (classe === 'todas' || classe === linha.classe) &&
      (dificuldade === 'todas' || dificuldade === linha.dificuldade)
  })
  if (acertos === 'padrao' || !temTaxas.value) return filtradas
  return aplicarMetrica(filtradas.filter(linha => linha.taxa !== null), acertos, linha => linha.taxa)
})
const pontos = computed(() => props.grafico ? linhasFiltradas.value : [])
watch(() => props.grafico, () => {
  mostrarFiltro.value = false
})
watch([ampliar, pontos, () => props.grafico], ocultarDica)
const limitesY = computed(() => {
  if (!ampliar.value || !pontos.value.length) return [0, 1]
  const escores = pontos.value.map(ponto => ponto.escore).sort((a, b) => a - b)
  const corte = Math.floor(escores.length * 0.05)
  const minimo = escores[corte]
  const maximo = escores[escores.length - 1 - corte]
  const margem = Math.max(0.0001, (maximo - minimo) * 0.08)
  return [Math.max(0, minimo - margem), Math.min(1, maximo + margem)]
})
const mudancasEscala = computed(() => limitesY.value.filter(escore => escore > 0 && escore < 1))
const marcasY = computed(() => {
  const [minimo, maximo] = limitesY.value
  const centro = Array.from({ length: 3 }, (_, indice) => minimo + (maximo - minimo) * (indice + 1) / 4)
  return [0, ...(minimo > 0 ? [minimo] : []), ...centro, ...(maximo < 1 ? [maximo] : []), 1]
})
const x = taxa => 65 + taxa * 710 / 100
const y = escore => {
  const [minimo, maximo] = limitesY.value
  const base = minimo > 0 ? 280 : 335
  const topo = maximo < 1 ? 95 : 40
  if (escore < minimo) return 335 - (escore / minimo) * (335 - base)
  if (escore > maximo) return topo - (escore - maximo) / (1 - maximo) * (topo - 40)
  return base - (escore - minimo) / (maximo - minimo) * (base - topo)
}
</script>

<style scoped>
.correlacao-status {
  background: #fff3cd;
  border: 1px solid #ffeaa7;
  border-left: 4px solid #ffc107;
  padding: 1rem;
  border-radius: 6px;
  color: #856404;
  font-size: 0.95rem;
  margin: 0;
}

.formalidade-prova {
  color: #24374a;
  line-height: 1.5;
}

.tabela-questoes {
  padding: 1.5rem;
  background: white;
  border-radius: 8px;
  margin: 0;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

.tabela-questoes .grafico-cabecalho { margin-bottom: .5rem; }
.grafico-subtitulo { margin: .5rem 0 1rem; color: #666; font-size: .9rem; }

.tabela-rolagem { max-height: 520px; overflow: auto; border: 1px solid #e0e0e0; border-radius: 8px; }
.questoes-tabela { width: 100%; border-collapse: collapse; text-align: left; font-size: .9rem; }
.questoes-tabela th, .questoes-tabela td { padding: .7rem .85rem; border-bottom: 1px solid #eaecf0; }
.questoes-tabela thead th { position: sticky; top: 0; z-index: 1; background: #f8fafc; color: #475467; font-size: .8rem; font-weight: 700; }
.questoes-tabela tbody th { color: #263238; font-weight: 600; }
.questoes-tabela tbody tr:hover { background: #f8fafc; }
.tabela-selo { display: inline-flex; padding: .25rem .55rem; border-radius: 999px; font-size: .8rem; font-weight: 600; white-space: nowrap; }
.tabela-selo.formal { background: #e6f0fa; color: #0065a8; }
.tabela-selo.informal { background: #F5F0FF; color: #5B3A9E; }
.tabela-selo.sem_escore { background: #f0f2f5; color: #475467; }

@media (max-width: 600px) {
  .tabela-questoes { padding: 1rem; }
  .tabela-questoes .grafico-cabecalho { align-items: flex-start; }
  .questoes-tabela { min-width: 500px; }
}

.aviso {
  background: #f0f5fa;
  padding: 12px;
  border-radius: 6px;
}

.carregamento {
  max-width: 40rem;
  margin: 1.5rem auto;
  color: #24364b;
  font-size: .95rem;
}

.carregamento p { margin: 0; }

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

.carregamento .contagem-carregamento,
.carregamento .sugestao-filtro { margin-top: .75rem; }
.carregamento .sugestao-filtro { font-size: .88rem; line-height: 1.5; color: #536273; }

@keyframes avancar-carregamento {
  from { transform: translateX(-100%); }
  to { transform: translateX(250%); }
}

@media (prefers-reduced-motion: reduce) {
  .barra-carregamento span { animation: none; }
}

.formalidade {
  padding: 1.5rem;
  margin: 1.5rem 0;
  border: 0;
  border-radius: 8px;
  background: white;
  box-shadow: 0 1px 4px rgb(0 0 0 / 8%);
  color: #263238;
  font-family: inherit;
}

.grafico-cabecalho {
  display: flex;
  align-items: center;
  gap: .5rem;
}

.formalidade .grafico-cabecalho { margin-bottom: .25rem; }

.grafico-cabecalho h3 {
  margin: 0;
  color: #263238;
  font-size: 1.25rem;
}

.formalidade p {
  font-size: 1rem;
  color: #536273;
}
.formalidade .carregamento p { font-size: inherit; color: inherit; }
.formalidade .carregamento .sugestao-filtro { font-size: .88rem; color: #536273; }
.formalidade .grafico-subtitulo {
  margin: 0 0 1.5rem;
  color: #666;
  font-size: .9rem;
  line-height: inherit;
}
.grafico-subtitulo + .ampliar-formalidade { margin-top: 0; }

.ampliar-formalidade {
  display: flex;
  width: fit-content;
  align-items: center;
  gap: 8px;
  margin-top: 1.5rem;
  cursor: pointer;
}

.ampliar-formalidade input { accent-color: #0070c0; }
.formalidade .nota-correlacao { font-size: .9rem; }
.rolagem { overflow-x: auto; }

.tooltip-mouse {
  position: fixed;
  z-index: 10000;
  pointer-events: none;
  white-space: pre-line;
  box-sizing: border-box;
  max-width: calc(100vw - 16px);
  max-height: calc(100vh - 16px);
  overflow: hidden;
  background: #111827;
  color: #fff;
  padding: 10px 12px;
  border: 1px solid #334155;
  border-radius: 5px;
  box-shadow: 0 4px 12px #0003;
  font: 12px/1.6 system-ui, sans-serif;
}

.desempenho-svg {
  width: 100%;
  height: auto;
  min-width: 640px;
}

.desempenho-svg text {
  fill: #34455a;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 10px;
}

.desempenho-svg circle:focus {
  stroke: #171717;
  stroke-width: 3;
}

.formalidade :focus-visible {
  outline: 3px solid #c57900;
  outline-offset: 3px;
}

.legenda-questoes {
  display: flex;
  flex-wrap: wrap;
  gap: 15px;
  margin: 1rem 0;
  font-size: .85rem;
}
.legenda-questoes > span {
  display: inline-flex;
  align-items: center;
  gap: .5rem;
}
.legenda-questoes i {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 1px solid currentColor;
  box-sizing: border-box;
  border-radius: 50%;
  flex-shrink: 0;
  background: currentColor;
}

.formal { color: #0070c0; }
.informal { color: #be3654; }

.filter-btn {
  display: flex;
  align-items: center;
  gap: .5rem;
  padding: .45rem .8rem;
  border: 2px solid #0070c0;
  border-radius: 6px;
  background: white;
  color: #0070c0;
  font-family: revert;
  font-size: revert;
  line-height: normal;
  font-weight: 600;
  cursor: pointer;
}

.filter-wrapper { position: relative; margin-left: auto; }
.filter-btn svg { width: 16px; height: 16px; flex-shrink: 0; }
.filter-menu {
  position: absolute;
  top: calc(100% + .5rem);
  right: 0;
  z-index: 20;
  width: 260px;
  max-width: calc(100vw - 80px);
  max-height: 65vh;
  overflow-y: auto;
  padding: .75rem;
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  background: white;
  box-shadow: 0 10px 30px rgb(0 0 0 / 15%);
}

.filter-secao { margin: 0; padding: 0 0 .75rem; border: 0; min-width: 0; }
.filter-secao + .filter-secao { border-top: 1px solid #e0e0e0; padding-top: .75rem; }
.filter-secao legend { padding: .25rem .5rem; color: #667085; font-size: .75rem; font-weight: 700; }
.filter-lista { max-height: 9rem; overflow-y: auto; }
.filter-option {
  display: flex;
  align-items: center;
  gap: .6rem;
  padding: .55rem .5rem;
  border-radius: 4px;
  color: #333;
  font-size: .9rem;
  cursor: pointer;
}
.filter-option:hover { background: #f5f5f5; }
.filter-option input { margin: 0; accent-color: #0070c0; }
.filter-rodape {
  display: flex;
  justify-content: space-between;
  gap: .5rem;
  padding-top: .75rem;
  border-top: 1px solid #e0e0e0;
}
.filter-rodape button { padding: .5rem .75rem; border: 0; border-radius: 6px; cursor: pointer; }
.filter-limpar { background: white; color: #475467; }
.filter-aplicar { background: #0070c0; color: white; font-weight: 600; }
details .filter-btn { width: fit-content; }

.correlacao-notas { padding-left: 1.25rem; }
.correlacao-notas li { margin: .5rem 0; }

@media (max-width: 600px) {
  .formalidade { padding: 14px; }
  .grafico-cabecalho { flex-wrap: wrap; }
}
</style>
