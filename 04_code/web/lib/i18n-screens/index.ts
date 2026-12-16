// Textes des écrans redessinés (maquettes v3), un fichier par espace, fusionnés dans DICT (lib/i18n.ts).
import { STUDENT } from "./student";
import { TEACHER_LOOP } from "./teacher-loop";
import { TEACHER_TOOLS } from "./teacher-tools";
import { ACCESS } from "./access";
import { SCHOOL } from "./school";
import { ATLAS } from "./atlas";
import { INDIVIDUAL } from "./individual";
import { CONNECTOR } from "./connector";
import { ASSISTANTS_HELP } from "./assistants-help";
import { CLASSES } from "./classes";

export const SCREENS = {
  ...STUDENT,
  ...TEACHER_LOOP,
  ...TEACHER_TOOLS,
  ...ACCESS,
  ...SCHOOL,
  ...ATLAS,
  ...INDIVIDUAL,
  ...CONNECTOR,
  ...ASSISTANTS_HELP,
  ...CLASSES,
} as const;
