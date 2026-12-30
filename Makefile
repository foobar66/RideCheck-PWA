.DEFAULT_GOAL := help

DEPLOY_URL      ?= https://ridecheck.foobar66.com/sw.js
DEPLOY_TIMEOUT  ?= 720
DEPLOY_INTERVAL ?= 15

help:
	@echo "RideCheck PWA (cloudflare-pwa) Makefile — beschikbare targets:"
	@echo "  make test        Draai alle Node.js unit tests (npm test)"
	@echo "  make test-e2e    Draai de Playwright-browsertests"
	@echo "  make verify      Tests + Worker dry-run build + runtime smoke test (npm run verify)"
	@echo "  make dev         Start lokale Cloudflare Worker dev-server (npm run dev)"
	@echo "  make bump        Verhoog PWA-versienummer handmatig (npm run bump)"
	@echo "  make commit      Draai verify, commit alle wijzigingen (optioneel MSG=...) en push"
	@echo "  make deploywait  Wacht tot de lokale Cloudflare PWA-versie live staat"
	@echo "  make help        Toon dit overzicht"

test:
	npm test

test-e2e:
	npm run test:e2e

verify:
	npm run verify

dev:
	npm run dev

bump:
	npm run bump

commit: verify
	@if [ -z "$$(git status --porcelain)" ]; then \
		echo "Geen wijzigingen om te committen."; \
	else \
		msg="$$MSG"; \
		git add -A && git commit -m "$${msg:-$$(date)}"; \
	fi
	git push

deploywait:
	@expected=$$(sed -n 's/^const CACHE_NAME = "ridecheck-public-\(v[0-9][0-9]*\)";/\1/p' public/sw.js | head -n 1); \
	if [ -z "$$expected" ]; then \
		echo "Kon lokale versie niet lezen uit public/sw.js" >&2; \
		exit 1; \
	fi; \
	echo "Wachten op $$expected op $(DEPLOY_URL) (max. $(DEPLOY_TIMEOUT)s)..."; \
	start=$$(date +%s); \
	while :; do \
		live=$$(curl -fsSL -H "Cache-Control: no-cache" "$(DEPLOY_URL)" 2>/dev/null | sed -n 's/^const CACHE_NAME = "ridecheck-public-\(v[0-9][0-9]*\)";/\1/p' | head -n 1); \
		now=$$(date +%s); \
		elapsed=$$((now - start)); \
		if [ "$$live" = "$$expected" ]; then \
			printf "[%s] ✓ %s staat live (na %ss)!\a\n" "$$(date +%H:%M:%S)" "$$expected" "$$elapsed"; \
			exit 0; \
		fi; \
		printf "[%s] Live: %s — wacht op %s (%ss)...\n" "$$(date +%H:%M:%S)" "$${live:-onbereikbaar}" "$$expected" "$$elapsed"; \
		if [ "$$elapsed" -ge "$(DEPLOY_TIMEOUT)" ]; then \
			echo "Time-out na $(DEPLOY_TIMEOUT)s: $$expected staat nog niet live (live: $${live:-onbereikbaar})." >&2; \
			exit 1; \
		fi; \
		sleep "$(DEPLOY_INTERVAL)"; \
	done

.PHONY: help test test-e2e verify dev bump commit deploywait
