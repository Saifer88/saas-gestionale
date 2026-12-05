Prima di consegnare modifiche al codice, esegui dalla root `bash .github/scripts/check-local.sh`.
Durante lo sviluppo frontend usa `npm --prefix frontend run check:quick` per il feedback rapido.
Non considerare verificato un commit sulla base dei soli test mirati: riporta i controlli
falliti o non eseguiti e il motivo. I test JVM non sostituiscono la build nativa della PR.
