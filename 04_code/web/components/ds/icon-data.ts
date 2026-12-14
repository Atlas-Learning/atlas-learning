// Généré depuis components/bundle.js du design system Atlas (kit V02) — ne pas éditer à la main.
// 165 icônes : grille de 24, trait de 2, bouts et angles ronds, couleur du texte voisin.

export type Shape =
  | ["path", string]
  | ["circle", [number, number, number]]
  | ["dot", [number, number, number]]
  | ["ellipse", [number, number, number, number, number]]
  | ["text", [number, number, number, string]];

/** Icônes historiques de l'app, décrites par leurs formes. */
export const SHAPES: Record<string, Shape[]> = {
  "chevron-right": [
    [
      "path",
      "M9 6l6 6-6 6"
    ]
  ],
  "chevron-left": [
    [
      "path",
      "M15 6l-6 6 6 6"
    ]
  ],
  "chevron-down": [
    [
      "path",
      "M6 9l6 6 6-6"
    ]
  ],
  "arrow-right": [
    [
      "path",
      "M5 12h14M13 6l6 6-6 6"
    ]
  ],
  "check": [
    [
      "path",
      "M5 13l4 4L19 7"
    ]
  ],
  "close": [
    [
      "path",
      "M6 6l12 12M18 6L6 18"
    ]
  ],
  "info": [
    [
      "circle",
      [
        12,
        12,
        9
      ]
    ],
    [
      "path",
      "M12 16v-4M12 8h.01"
    ]
  ],
  "user": [
    [
      "circle",
      [
        12,
        8,
        4
      ]
    ],
    [
      "path",
      "M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"
    ]
  ],
  "more": [
    [
      "dot",
      [
        5,
        12,
        1.6
      ]
    ],
    [
      "dot",
      [
        12,
        12,
        1.6
      ]
    ],
    [
      "dot",
      [
        19,
        12,
        1.6
      ]
    ]
  ],
  "skill": [
    [
      "path",
      "M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"
    ],
    [
      "path",
      "M12 8v8M8 10v4M16 10v4"
    ]
  ]
};

/** Icônes du kit V02 (interface, matières, domaines) : contenu SVG statique, dessiné sur 24 × 24. */
export const KIT: Record<string, string> = {
  "arabic": "<g id=\"language-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 5h16q1 0 1 1v10q0 1-1 1h-2v3.5L14 17H4q-1 0-1-1V6q0-1 1-1Z\"/></g><g transform=\"translate(6.896999999999999 7.211599999999999) scale(1) rotate(0)\"><g transform=\"translate(-0.30240000000000006 5.5608) scale(0.008400000000000001) rotate(0)\"><path d=\"M337 240Q190 240 113.0 170.0Q36 100 36 -27Q36 -72 48.5 -127.0Q61 -182 83 -235L169 -209Q150 -167 138.0 -123.5Q126 -80 126 -47Q126 22 172.5 60.5Q219 99 300 99H374Q466 99 508.5 59.0Q551 19 551 -66Q551 -84 547.0 -117.0Q543 -150 531 -205L521 -255L617 -274L627 -224Q632 -198 636.0 -175.0Q640 -152 642 -131H644L697 -221Q734 -283 771.0 -326.0Q808 -369 848.0 -396.0Q888 -423 931.5 -435.0Q975 -447 1024 -447Q1136 -447 1193.5 -386.0Q1251 -325 1251 -216Q1251 -103 1189.0 -51.5Q1127 0 997 0H642Q628 123 553.5 181.5Q479 240 337 240ZM997 -131Q1085 -131 1122.0 -149.5Q1159 -168 1159 -219Q1159 -268 1130.5 -292.0Q1102 -316 1039 -316H1009Q965 -316 932.0 -311.5Q899 -307 871.5 -294.5Q844 -282 821.0 -259.5Q798 -237 775 -202L732 -137L735 -131ZM985 -539Q961 -539 945.5 -553.5Q930 -568 930 -600Q930 -633 945.5 -647.5Q961 -662 985 -662H1002Q1026 -662 1041.5 -647.5Q1057 -633 1057 -600Q1057 -568 1041.5 -553.5Q1026 -539 1002 -539Z\" fill=\"currentColor\" stroke=\"none\" stroke-width=\"0\" stroke-linecap=\"round\" stroke-linejoin=\"round\" /></g></g></g>",
  "arts": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M13 21a9 9 0 1 1 8-10q0 4-5 4-4-1-2 4Z\"/><circle cx=\"7\" cy=\"12\" r=\".6\"/><circle cx=\"10\" cy=\"7\" r=\".6\"/><circle cx=\"15\" cy=\"8\" r=\".6\"/></g></g>",
  "biology": "<g id=\"leaf-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 20Q20 21 20 4Q4 5 4 20ZM4 20l10-10\"/></g></g>",
  "business": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 8h16v12H4ZM9 8V4h6v4M4 13h16M12 13v3\"/></g></g>",
  "chemistry": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10 8l-3 7M14 8l3 7M9 18h6\"/><circle cx=\"12\" cy=\"5\" r=\"3\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/><circle cx=\"18\" cy=\"18\" r=\"3\"/></g></g>",
  "english": "<g id=\"language-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 5H4Q3 5 3 6v10q0 1 1 1h2v3.5l4-3.5h10q1 0 1-1V6q0-1-1-1Z\"/></g><g transform=\"translate(8.976 7.6496) scale(1) rotate(0)\"><g transform=\"translate(-0.20159999999999997 6.700799999999999) scale(0.0096) rotate(0)\"><path d=\"M514 0 458 -178H210L155 0H21L255 -698H419L651 0ZM336 -578H331L242 -291H426Z\" fill=\"currentColor\" stroke=\"none\" stroke-width=\"0\" stroke-linecap=\"round\" stroke-linejoin=\"round\" /></g></g></g>",
  "geometry": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 21L3 4l18 17ZM3 16h5v5\"/></g></g>",
  "health": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12h5l2-6 4 12 2-6h5\"/></g></g>",
  "islamic": "<g id=\"approvedSubject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M19.5 14.2A8 8 0 1 1 9.8 4.5a6.4 6.4 0 0 0 9.7 9.7z\"/></g></g>",
  "math": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7h7M6.5 3.5v7M14 7h7M4 15l5 5M4 20l5-5M14 16h7M14 20h7\"/></g></g>",
  "measure": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7h18v10H3ZM7 7v4M12 7v6M17 7v4\"/></g></g>",
  "physics": "<g id=\"atom-0\"><ellipse cx=\"12\" cy=\"12\" rx=\"9.5\" ry=\"3.8\" transform=\"rotate(0 12 12)\" stroke=\"currentColor\" stroke-width=\"2\" fill=\"none\"/><ellipse cx=\"12\" cy=\"12\" rx=\"9.5\" ry=\"3.8\" transform=\"rotate(60 12 12)\" stroke=\"currentColor\" stroke-width=\"2\" fill=\"none\"/><ellipse cx=\"12\" cy=\"12\" rx=\"9.5\" ry=\"3.8\" transform=\"rotate(-60 12 12)\" stroke=\"currentColor\" stroke-width=\"2\" fill=\"none\"/><circle cx=\"12\" cy=\"12\" r=\"0.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"/></g>",
  "science": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 3h8M10 3v7L4 20h16l-6-10V3M8 14h8\"/></g></g>",
  "social": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12h18M12 3q-8 9 0 18q8-9 0-18\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/></g></g>",
  "sport": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 10v4M5 7v10M19 7v10M22 10v4M5 12h14\"/></g></g>",
  "technology": "<g id=\"subject-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 6h12v12H6ZM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3M10 10h4v4h-4Z\"/></g></g>",
  "bell": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 10q0-6 7-6t7 6v4l2 3H3l2-3ZM10 20q2 2 4 0 M12 2v2\"/></g></g>",
  "calendar": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 5h18v16H3ZM3 10h18M8 3v4M16 3v4M8 15h2\"/></g></g>",
  "class": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 4h11v7H3ZM16 4h5v7h-5ZM3 14h5v7H3ZM11 14h10v7H11Z\"/></g></g>",
  "copy": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 8h13v13H8ZM4 16H3V3h13v1\"/></g></g>",
  "download": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6\"/></g></g>",
  "eye": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 12Q12 -3 22 12Q12 27 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></g></g>",
  "filter": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 4h18l-7 9v6l-4 2v-8Z\"/></g></g>",
  "goal": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M11 13L20 4M17 3v4h4\"/><circle cx=\"11\" cy=\"13\" r=\"9\"/><circle cx=\"11\" cy=\"13\" r=\"5\"/></g></g>",
  "help": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17v.1\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/></g></g>",
  "home": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 11l9-8 9 8v10h-6v-7H9v7H3Z\"/></g></g>",
  "language": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12h18M12 3q-8 9 0 18q8-9 0-18\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/></g></g>",
  "link": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10 7l2-2a5 5 0 0 1 7 7l-2 2M7 10l-2 2a5 5 0 0 0 7 7l2-2M9 15l6-6\"/></g></g>",
  "lock": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3M12 15v2\"/></g></g>",
  "logout": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 4H4v16h8M10 12h11m-5-5 5 5-5 5\"/></g></g>",
  "map": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2Z M9 3v15M15 6v15\"/></g></g>",
  "message": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 4h18v13H9l-6 4ZM7 9h10M7 13h6\"/></g></g>",
  "mute": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 9h4l5-5v16l-5-5H3ZM16 9l6 6M22 9l-6 6\"/></g></g>",
  "pencil": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 16L17 3l4 4-13 13-5 1ZM14 6l4 4\"/></g></g>",
  "plus": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 4v16M4 12h16\"/></g></g>",
  "print": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M7 8V3h10v5M7 17H3V8h18v9h-4M7 14h10v7H7ZM17 11h1\"/></g></g>",
  "project": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 4h20M4 5v11h16V5M12 16v5m-4 0h8M10 8l5 2-5 3z\"/></g></g>",
  "refresh": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 10a8 8 0 0 1 15-2M19 3v5h-5M20 14a8 8 0 0 1-15 2M5 21v-5h5\"/></g></g>",
  "replay": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 10a8 8 0 1 1 1 7 M4 4v6h6 M11 9l5 3-5 3z\"/></g></g>",
  "report": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 3h10l4 4v14H5ZM9 16v-3m3 3V9m3 7v-5\"/></g></g>",
  "school": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 9l10-6 10 6M4 9v12h16V9M9 21v-6h6v6\"/><circle cx=\"12\" cy=\"10\" r=\"1.5\"/></g></g>",
  "search": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15 15l6 6\"/><circle cx=\"10\" cy=\"10\" r=\"7\"/></g></g>",
  "settings": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7h3m6 0h9M3 17h9m6 0h3\"/><circle cx=\"9\" cy=\"7\" r=\"3\"/><circle cx=\"15\" cy=\"17\" r=\"3\"/></g></g>",
  "sound": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q6 7 0 14\"/></g></g>",
  "student": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l10 5-10 5L2 8ZM6 10v7q6 5 12 0v-7M22 8v7\"/></g></g>",
  "trash": "<g id=\"interface-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 6h18M5 6l1 15h12l1-15M9 6V3h6v3M10 10v7m4-7v7\"/></g></g>",
  "arabic-grammar": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 6h16M8 11h12M13 16h7M18 21h2\"/><circle cx=\"5\" cy=\"16\" r=\"2\"/></g></g>",
  "arabic-letters": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 9q-2 9 7 9t9-9M8 5v.1M14 5v.1M11 9v.1\"/></g></g>",
  "arabic-morphology": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10 3h5v5h-5ZM12 8v5M4 13h16M4 13v6M12 13v6M20 13v6\"/></g></g>",
  "arabic-prosody": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 11v2M7 8v8M12 4v16M17 7v10M21 11v2\"/></g></g>",
  "arabic-rhetoric": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 8h4l6-4v16l-6-4H3ZM17 9q4 3 0 6M10 20H6\"/></g></g>",
  "arabic-spelling": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 10h16v8H4ZM8 4h8M7 21h10M9 10v8M15 10v8\"/></g></g>",
  "arabic-vocabulary": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 5h16v11H9l-5 4ZM8 9h8M12 12h4\"/></g></g>",
  "arts-Emirati-heritage": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 14h18l-4 6H7ZM11 14V3L4 12h7M14 5l5 6h-5Z\"/></g></g>",
  "arts-Islamic-art": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 4h16v16H4ZM12 4l8 8-8 8-8-8Z\"/></g></g>",
  "arts-art-criticism": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15 15l6 6M6 10q4-6 8 0-4 6-8 0\"/><circle cx=\"10\" cy=\"10\" r=\"7\"/></g></g>",
  "arts-art-history": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 5h18v14H3ZM4 16l6-6 5 5 2-2 4 4\"/><circle cx=\"16\" cy=\"9\" r=\"1\"/></g></g>",
  "arts-colour": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"9\" cy=\"14\" r=\"6\"/><circle cx=\"15\" cy=\"14\" r=\"6\"/><circle cx=\"12\" cy=\"8\" r=\"6\"/></g></g>",
  "arts-elements-of-art": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 4h7v7H3ZM4 20l5-7 5 7Z\"/><circle cx=\"17\" cy=\"8\" r=\"4\"/></g></g>",
  "arts-instruments": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M14 11l5-8 3 2-7 10M8 14l3 3\"/><circle cx=\"10\" cy=\"15\" r=\"6\"/></g></g>",
  "arts-materials": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 18L4 4h6l1 14M6 8h4M14 20l1-13 3-4 3 4-1 13Z\"/></g></g>",
  "arts-music-heritage": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 7q8-6 16 0v10q-8 6-16 0ZM4 7q8 6 16 0M5 10l4 7 4-5 5 6\"/></g></g>",
  "arts-music-history": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M11 14V7l5 1\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"9\" cy=\"14\" r=\"2\"/></g></g>",
  "arts-music-theory": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 17V6l11-3v12M9 10l11-3\"/><circle cx=\"6\" cy=\"17\" r=\"3\"/><circle cx=\"17\" cy=\"15\" r=\"3\"/></g></g>",
  "arts-perspective": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 4h18v16H3ZM3 4l18 16M3 20L21 4\"/></g></g>",
  "arts-principles-of-design": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 4h5v16H4ZM13 7h7v10h-7ZM3 21h18\"/></g></g>",
  "arts-visual-communication": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 4h18v13H12l-5 4v-4H3ZM6 14l4-5 4 4 2-2 2 3\"/></g></g>",
  "biology-biochemistry": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 15l4-7h8l4 7-8 5ZM8 8l-1-5M16 8l3-4\"/></g></g>",
  "biology-cells": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15 16h1M16 7v1\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"10\" cy=\"11\" r=\"3\"/></g></g>",
  "biology-cellular-energy": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M14 2L5 14h6l-1 8 9-13h-6Z\"/></g></g>",
  "biology-ecology": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 13a8 8 0 1 0 4-8M3 3l1 5 5-1M10 15q0-6 6-6-1 6-6 6\"/></g></g>",
  "biology-genetics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 3C6 12 18 12 18 21M18 3C18 12 6 12 6 21M7 5h10M7 19h10\"/></g></g>",
  "biology-human-body": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 21V8M5 8l7 3 7-3M5 8v8M19 8v8M8 14l4 4 4-4\"/></g></g>",
  "biology-plants": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 21V9Q4 9 4 3q8 0 8 6M12 16Q12 8 21 8q0 8-9 8\"/></g></g>",
  "business-economics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 10h6M9 7v6M14 12q8 0 7 7H8v-2\"/><circle cx=\"9\" cy=\"10\" r=\"6\"/></g></g>",
  "business-enterprise": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 8h16v12H4ZM9 8V4h6v4M4 13h16M12 13v3\"/></g></g>",
  "business-finance": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7h18v13H3ZM4 7l12-4v4M21 11h-6v5h6\"/></g></g>",
  "business-marketing": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 9h5l10-5v16l-10-5H4ZM7 15l2 6h3l-2-6\"/></g></g>",
  "business-markets": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 9l2-6h14l2 6q-2 5-6 1-3 4-6 0-4 4-6-1ZM5 12v9h14v-9M10 21v-5h4v5\"/></g></g>",
  "business-organisation": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 3h8v5H8ZM12 8v5M5 16v-3h14v3M2 16h6v5H2ZM16 16h6v5h-6Z\"/></g></g>",
  "chemistry-acids-and-bases": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 3Q-2 17 8 17Q18 17 8 3ZM16 6h6M19 3v6M15 20h6\"/></g></g>",
  "chemistry-atomic-structure": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 8h1M17 18h1\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/></g></g>",
  "chemistry-bonding": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10 10h4M10 14h4\"/><circle cx=\"6\" cy=\"12\" r=\"4\"/><circle cx=\"18\" cy=\"12\" r=\"4\"/></g></g>",
  "chemistry-electrochemistry": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 9v11h16V9M8 15V4h8v11M6 12h4M14 12h4M16 10v4\"/></g></g>",
  "chemistry-equilibrium": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12h18M12 4v16M7 20h10M3 12l4 5 3-5M14 12l3 5 4-5\"/></g></g>",
  "chemistry-nuclear": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 16l3-2M11 21v-3\"/><circle cx=\"12\" cy=\"12\" r=\"4\"/><circle cx=\"6\" cy=\"8\" r=\"2\"/><circle cx=\"16\" cy=\"5\" r=\"2\"/><circle cx=\"18\" cy=\"17\" r=\"2\"/></g></g>",
  "chemistry-organic": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 8l7-4 7 4v8l-7 4-7-4ZM18 8l4-3M8 10v4M13 16l2-1\"/></g></g>",
  "chemistry-reactions": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 8h16l-4-4M20 16H4l4 4\"/></g></g>",
  "chemistry-redox": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 7h4M15 17h4M17 15v4M14 4q6 0 6 6M10 20q-6 0-6-6\"/><circle cx=\"7\" cy=\"7\" r=\"4\"/><circle cx=\"17\" cy=\"17\" r=\"4\"/></g></g>",
  "chemistry-solutions": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 3h14M7 3v12a5 5 0 0 0 10 0V3M7 12q2-2 5 0t5 0\"/></g></g>",
  "chemistry-states-of-matter": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 14h7v7H3ZM15 21q-5-3 2-11 7 8 2 11Z\"/><circle cx=\"6\" cy=\"6\" r=\"2\"/><circle cx=\"16\" cy=\"4\" r=\"1\"/></g></g>",
  "chemistry-stoichiometry": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 4h7M5 4v11a2 2 0 0 0 4 0V4M14 7h7M15 7v12h5V7M5 10h4\"/></g></g>",
  "chemistry-thermochemistry": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 4h9M6 4v6L3 19h12l-4-9V4M18 20q-2-2 1-5t0-6\"/></g></g>",
  "english-grammar": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 4h7v6H4ZM14 4h6v6h-6ZM4 15h16M4 20h8\"/></g></g>",
  "english-literature": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 3h14v18H5ZM9 3v9l3-3 3 3V3\"/></g></g>",
  "english-phonics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 9v6M8 7v10M12 3v18M16 9v6M20 6v12\"/></g></g>",
  "english-reading": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1ZM12 6v14\"/></g></g>",
  "english-vocabulary": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 4h12v12H9l-5 4ZM18 8h3v12l-4-2\"/></g></g>",
  "english-writing-mechanics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 19h18M5 14l11-11 4 4L9 18H5ZM12 7l4 4\"/></g></g>",
  "english-writing": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 20l3-6L18 3l3 3-11 11ZM5 20h15\"/></g></g>",
  "health-body": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 9C10 0 0 5 4 13L12 21L20 13C24 5 14 0 12 9Z\"/></g></g>",
  "health-careers": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 8h18v12H3ZM9 8V4h6v4M3 13h18M11 13v2h2v-2\"/></g></g>",
  "health-clinical": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 4v6a5 5 0 0 0 10 0V4M9 15v1q7 10 10-3\"/><circle cx=\"19\" cy=\"10\" r=\"2\"/></g></g>",
  "health-disease": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v3M12 18v3M3 12h3M18 12h3M5 5l3 3M16 16l3 3M10 10v1M14 14v1\"/><circle cx=\"12\" cy=\"12\" r=\"6\"/></g></g>",
  "health-first-aid": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 14L14 3q7-2 7 7L10 21q-9 0-7-7ZM7 10l7 7M10 7l7 7\"/></g></g>",
  "health-nutrition": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 9C0 3 3 21 8 21l4-1 4 1C21 21 24 3 12 9ZM12 9q-1-6 6-6\"/></g></g>",
  "health-public-health": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12l9-9 9 9M6 11v9h12v-9M9 13h6M12 10v6\"/></g></g>",
  "islamic-Islamic-history": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 5h14v14H5ZM9 8v8M12 8h4M12 12h4M12 16h2\"/></g></g>",
  "islamic-Quran-sciences": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 6Q8 3 12 7Q16 3 21 6V19Q16 16 12 20Q8 16 3 19ZM12 7v13M7 10l2 1M15 11l2-1\"/></g></g>",
  "islamic-beliefs": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/></g></g>",
  "islamic-fiqh": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v17M6 20h12M3 7h18M3 7q3 10 6 0M15 7q3 10 6 0\"/></g></g>",
  "islamic-manners": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 7q4-5 8 2 4-7 8-2 5 6-8 14Q-1 13 4 7Z\"/></g></g>",
  "islamic-prophets": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 19h5v-6h6V7h7M17 3l4 4-4 4\"/></g></g>",
  "islamic-seerah": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 20Q4 9 12 12T21 4M3 16V5h6v11M15 16v4h6v-4\"/></g></g>",
  "islamic-values": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 4l8 8-8 8-8-8ZM9 12l2 2 4-5\"/></g></g>",
  "islamic-worship": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 4v16h16V4M4 15q8-7 16 0M8 8l4-4 4 4\"/></g></g>",
  "math-algebra": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7l9-3 9 3M12 4v16M7 20h10M5 7l-3 7h6ZM19 7l-3 7h6Z\"/></g></g>",
  "math-calculus": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 19h18M5 21V3M5 17Q18 17 20 4M11 17L21 8\"/></g></g>",
  "math-data": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 20V4m0 16h17M9 16V9m5 7V5m5 11v-4\"/></g></g>",
  "math-geometry": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 21L3 4l18 17ZM3 16h5v5\"/></g></g>",
  "math-number": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 3L6 21M17 3l-2 18M3 9h18M3 15h18\"/></g></g>",
  "physics-electricity": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 3v6M16 3v6M5 9h14q-1 9-7 9t-7-9M12 18v4\"/></g></g>",
  "physics-measurement": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7h18v10H3ZM7 7v4M12 7v6M17 7v4\"/></g></g>",
  "physics-mechanics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/></g></g>",
  "physics-optics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 19L13 5l8 14ZM2 9l9 1 11-5M11 10l10 5\"/></g></g>",
  "physics-thermal": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 13V6a3 3 0 0 1 6 0v7a5 5 0 1 1-6 0ZM12 10v7M18 5h3M18 9h2\"/></g></g>",
  "physics-waves": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 9q5-6 10 0t10 0M2 16q5-6 10 0t10 0\"/></g></g>",
  "science-earth": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 6l6 1 1 4-5 1-1 5M21 13l-6 1v5\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/></g></g>",
  "science-life": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 20Q20 21 20 4Q4 5 4 20ZM4 20l10-10\"/></g></g>",
  "science-matter": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 7l8-4 8 4v10l-8 4-8-4ZM4 7l8 5 8-5M12 12v9\"/></g></g>",
  "science-physics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 12h5l3-8 4 16 3-8h5\"/></g></g>",
  "social-civics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 8l9-5 9 5ZM4 20h16M6 11v6M12 11v6M18 11v6\"/></g></g>",
  "social-community": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 11l8-7 8 7M6 10v10h12V10M2 16h4M18 16h4\"/></g></g>",
  "social-economics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 19V9M10 19V5M16 19v-7M3 19h18M15 5h6v6\"/></g></g>",
  "social-geography": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12h18M12 3q-8 9 0 18q8-9 0-18\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/></g></g>",
  "social-history": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 3h14M5 21h14M7 3q0 7 5 9-5 2-5 9M17 3q0 7-5 9 5 2 5 9\"/></g></g>",
  "social-map-skills": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M16 7l-2 7-6 3 2-7Z\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/></g></g>",
  "social-moral-education": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 21L4 13Q0 3 9 5l3 3 3-3q9-2 5 8ZM8 12l3 3 5-5\"/></g></g>",
  "social-national-identity": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l8 4v10l-8 4-8-4V7ZM7 14l4-4 3 3 3-3\"/></g></g>",
  "social-sustainability": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 18Q2 4 20 4q0 15-15 14ZM3 21l13-13M7 18h11\"/></g></g>",
  "sport-body": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 6q7 6 14 0M12 9v11M6 13l6 3 6-3M5 6V4M19 6V4\"/></g></g>",
  "sport-fitness": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 10v4M5 7v10M19 7v10M22 10v4M5 12h14\"/></g></g>",
  "sport-health": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12h5l2-6 4 12 2-6h5\"/></g></g>",
  "sport-movement": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 6h9M5 12h15M3 18h11M16 8l4 4-4 4\"/></g></g>",
  "sport-safety": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l8 3v6q0 6-8 9-8-3-8-9V6ZM8 12l3 3 5-6\"/></g></g>",
  "sport-sport": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3q0 9 9 9M3 12q9 0 9 9M6 6l12 12\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/></g></g>",
  "technology-AI-concepts": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 7v3M7 17l4-3M13 14l4 3M5 16V9M19 16V9\"/><circle cx=\"12\" cy=\"5\" r=\"2\"/><circle cx=\"5\" cy=\"18\" r=\"2\"/><circle cx=\"19\" cy=\"18\" r=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/></g></g>",
  "technology-AI-ethics": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7h18M12 3v18M8 21h8M5 7l-3 8h6ZM19 7l-3 8h6Z\"/></g></g>",
  "technology-algorithms": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 3h6v4H9ZM12 7v5H5v4M12 12h7v4M2 16h6v5H2ZM16 16h6v5h-6Z\"/></g></g>",
  "technology-cybersecurity": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l8 3v6q0 5-8 9-8-4-8-9V6ZM12 13v2\"/><circle cx=\"12\" cy=\"11\" r=\"1.5\"/></g></g>",
  "technology-data": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 6a8 3 0 0 1 16 0v12a8 3 0 0 1-16 0ZM4 6a8 3 0 0 0 16 0M4 12a8 3 0 0 0 16 0\"/></g></g>",
  "technology-devices": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 5h13v10H3ZM5 19h7M18 9h4v11h-4Z\"/></g></g>",
  "technology-digital-citizenship": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l8 3v6q0 5-8 9-8-4-8-9V6ZM8 12l3 3 5-6\"/></g></g>",
  "technology-networks": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M7 5h10M5 7v10M19 7v10M7 19h10M7 7l10 10\"/><circle cx=\"5\" cy=\"5\" r=\"2\"/><circle cx=\"19\" cy=\"5\" r=\"2\"/><circle cx=\"5\" cy=\"19\" r=\"2\"/><circle cx=\"19\" cy=\"19\" r=\"2\"/></g></g>",
  "technology-programming": "<g id=\"domain-0\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16\"/></g></g>"
};
