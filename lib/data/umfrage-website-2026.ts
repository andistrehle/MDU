// ============================================================
// Website-Umfrage November 2026 — eingefrorenes Ergebnis (Betreiber, 01.12.2026)
// ============================================================
// Ausgezählt am 01.12.2026 aus umfrage_antworten (umfrage = 'website-2026-11'), Umfrage lief
// 15.–28.11.2026. Fest abgelegt, weil die Umfrage beendet ist und die Seite statisch bleiben soll.
// „ned“ = nur „Geh ma ned auf'n Wecker“ (zählt als teilgenommen, Betreiber). Je Frage `n` = Zahl
// der Antworten auf DIESE Frage (nicht alle bekamen jede Frage). Texte/Optionen: lib/umfrage.ts.
// ============================================================

export const UMFRAGE_ERGEBNIS = {
  "teilgenommen": 143,
  "beantwortet": 128,
  "ned": 15,
  "von": "2026-11-15",
  "bis": "2026-11-28",
  "fragen": {
    "rolle": {
      "n": 125,
      "werte": {
        "spieler": 77,
        "co": 10,
        "tc": 29,
        "fan": 9
      }
    },
    "haeufigkeit": {
      "n": 126,
      "werte": {
        "spieltag": 43,
        "taeglich": 13,
        "woche": 57,
        "selten": 13
      }
    },
    "geraet": {
      "n": 125,
      "werte": {
        "app": 45,
        "handy": 66,
        "pc": 12,
        "tablet": 2
      }
    },
    "modus": {
      "n": 124,
      "werte": {
        "hell": 35,
        "dunkel": 71,
        "beide": 13,
        "unbekannt": 5
      }
    },
    "gesamt": {
      "n": 123,
      "werte": {
        "4": 32,
        "5": 81,
        "3": 6,
        "1": 4
      }
    },
    "zurecht": {
      "n": 118,
      "werte": {
        "oft_nicht": 2,
        "sehr": 66,
        "meist": 50
      }
    },
    "spielbericht": {
      "n": 112,
      "werte": {
        "5": 62,
        "4": 33,
        "nicht": 11,
        "3": 6
      }
    },
    "push": {
      "n": 107,
      "werte": {
        "passt": 50,
        "will_nicht": 42,
        "zuviel": 5,
        "weiss_nicht": 10
      }
    },
    "bericht": {
      "n": 121,
      "werte": {
        "nie": 11,
        "immer": 51,
        "manchmal": 59
      }
    },
    "ticker": {
      "n": 120,
      "werte": {
        "noch_nicht": 60,
        "zuschauer": 45,
        "kenne_nicht": 7,
        "eintragen": 8
      }
    },
    "team_manager": {
      "n": 99,
      "werte": {
        "ja": 40,
        "nein": 38,
        "kenne_nicht": 21
      }
    },
    "tm_nein": {
      "n": 30,
      "werte": {
        "stur": 15,
        "captain": 9,
        "okay": 6
      }
    },
    "empfehlen": {
      "n": 120,
      "werte": {
        "8": 21,
        "10": 67,
        "5": 4,
        "9": 15,
        "7": 9,
        "6": 3,
        "1": 1
      }
    },
    "einstieg": {
      "n": 128,
      "werte": {
        "muas": 13,
        "dabei": 115
      }
    },
    "bereiche": {
      "n": 120,
      "werte": {
        "spielplan": 92,
        "ergebnisse": 89,
        "einzel": 60,
        "spielberichte": 54,
        "tabellen": 90,
        "news": 36,
        "teams": 28,
        "lokale": 27,
        "profile": 19
      }
    },
    "wunsch": {
      "n": 89,
      "werte": {
        "whatsapp": 35,
        "statistik": 10,
        "mdc": 18,
        "brett": 33,
        "kalender": 40,
        "forum": 9,
        "sonst": 4
      }
    }
  }
} as const;
