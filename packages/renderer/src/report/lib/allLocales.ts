// Registers the report messages of every language. For servers and exports, where the language is
// only known per request; browsers should call `loadReportMessages` instead.

import en from "../../locales/en-report.js";
import es from "../../locales/es-report.js";
import ja from "../../locales/ja-report.js";
import ko from "../../locales/ko-report.js";
import ptBR from "../../locales/pt-BR-report.js";
import zhHans from "../../locales/zh-Hans-report.js";
import zhHant from "../../locales/zh-Hant-report.js";
import { addReportMessages } from "./copy.js";

addReportMessages("en", en);
addReportMessages("zh-Hans", zhHans);
addReportMessages("zh-Hant", zhHant);
addReportMessages("ja", ja);
addReportMessages("ko", ko);
addReportMessages("es", es);
addReportMessages("pt-BR", ptBR);
