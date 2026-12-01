"""Classifica em lote o texto das questões de uma prova recebida via stdin."""

import json
import sys
from contextlib import redirect_stdout


def emitir(evento):
    print(json.dumps(evento), flush=True)


def main():
    textos = json.load(sys.stdin)
    escores = [None] * len(textos)
    indices = []
    sem_texto = []
    for indice, texto in enumerate(textos):
        if texto.strip():
            indices.append(indice)
        else:
            sem_texto.append((indice, None))

    progresso = "--progresso" in sys.argv
    analisadas = len(sem_texto)
    if progresso and analisadas:
        emitir({"analisadas": analisadas, "lote": sem_texto})

    if indices:
        with redirect_stdout(sys.stderr):
            from analyze_formality import classify_formality, load_model

            tokenizer, model = load_model()

        tamanho_lote = 8
        for inicio in range(0, len(indices), tamanho_lote):
            lote = indices[inicio:inicio + tamanho_lote]
            with redirect_stdout(sys.stderr):
                resultados = classify_formality(
                    [textos[indice] for indice in lote], tokenizer, model,
                    batch_size=tamanho_lote, padding="longest"
                )
            for indice, resultado in zip(lote, resultados):
                escores[indice] = resultado["formal_score"]
            analisadas += len(lote)
            if progresso:
                emitir({"analisadas": analisadas, "lote": [(indice, escores[indice]) for indice in lote]})

    json.dump(escores, sys.stdout)


if __name__ == "__main__":
    main()
