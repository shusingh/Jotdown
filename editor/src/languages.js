// Code-block language registry.
//
// Lezer grammars (most accurate) cover the most common languages; everything
// else uses stream parsers from @codemirror/legacy-modes, which are small and
// good enough for note-sized snippets. All languages are lazy-loaded, a note
// only pays for the languages its code blocks actually use.

import {LanguageDescription, LanguageSupport, StreamLanguage} from "@codemirror/language";

import {javascript} from "@codemirror/lang-javascript";
import {python} from "@codemirror/lang-python";
import {css} from "@codemirror/lang-css";
import {html} from "@codemirror/lang-html";
import {json} from "@codemirror/lang-json";

import {swift} from "@codemirror/legacy-modes/mode/swift";
import {shell} from "@codemirror/legacy-modes/mode/shell";
import {go} from "@codemirror/legacy-modes/mode/go";
import {rust} from "@codemirror/legacy-modes/mode/rust";
import {ruby} from "@codemirror/legacy-modes/mode/ruby";
import {standardSQL} from "@codemirror/legacy-modes/mode/sql";
import {yaml} from "@codemirror/legacy-modes/mode/yaml";
import {toml} from "@codemirror/legacy-modes/mode/toml";
import {lua} from "@codemirror/legacy-modes/mode/lua";
import {perl} from "@codemirror/legacy-modes/mode/perl";
import {c, cpp, java, kotlin, objectiveC, csharp, scala, dart} from "@codemirror/legacy-modes/mode/clike";
import {r} from "@codemirror/legacy-modes/mode/r";
import {julia} from "@codemirror/legacy-modes/mode/julia";
import {haskell} from "@codemirror/legacy-modes/mode/haskell";
import {erlang} from "@codemirror/legacy-modes/mode/erlang";
import {scheme} from "@codemirror/legacy-modes/mode/scheme";
import {powerShell} from "@codemirror/legacy-modes/mode/powershell";
import {dockerFile} from "@codemirror/legacy-modes/mode/dockerfile";
import {diff} from "@codemirror/legacy-modes/mode/diff";
import {nginx} from "@codemirror/legacy-modes/mode/nginx";
import {properties} from "@codemirror/legacy-modes/mode/properties";
import {protobuf} from "@codemirror/legacy-modes/mode/protobuf";
import {groovy} from "@codemirror/legacy-modes/mode/groovy";

// load() must resolve to a LanguageSupport, a bare Language makes CodeMirror's
// getCodeParser read `.support.language` of undefined and crash on re-parse.
const legacy = (parser) => async () => new LanguageSupport(StreamLanguage.define(parser));

export const codeLanguages = [
  // Lezer grammars.
  LanguageDescription.of({
    name: "javascript", alias: ["js", "jsx", "ts", "tsx", "typescript", "node", "mjs"],
    load: async () => javascript({typescript: true}),
  }),
  LanguageDescription.of({name: "python", alias: ["py"], load: async () => python()}),
  LanguageDescription.of({name: "css", alias: ["scss", "less"], load: async () => css()}),
  LanguageDescription.of({name: "html", alias: ["htm", "xml", "svg", "vue"], load: async () => html()}),
  LanguageDescription.of({name: "json", alias: ["jsonc"], load: async () => json()}),
  // Stream parsers.
  LanguageDescription.of({name: "swift", load: legacy(swift)}),
  LanguageDescription.of({name: "shell", alias: ["sh", "bash", "zsh", "console"], load: legacy(shell)}),
  LanguageDescription.of({name: "go", alias: ["golang"], load: legacy(go)}),
  LanguageDescription.of({name: "rust", alias: ["rs"], load: legacy(rust)}),
  LanguageDescription.of({name: "ruby", alias: ["rb"], load: legacy(ruby)}),
  LanguageDescription.of({name: "sql", alias: ["mysql", "postgres", "postgresql", "sqlite"], load: legacy(standardSQL)}),
  LanguageDescription.of({name: "yaml", alias: ["yml"], load: legacy(yaml)}),
  LanguageDescription.of({name: "toml", load: legacy(toml)}),
  LanguageDescription.of({name: "lua", load: legacy(lua)}),
  LanguageDescription.of({name: "perl", alias: ["pl"], load: legacy(perl)}),
  LanguageDescription.of({name: "c", alias: ["h"], load: legacy(c)}),
  LanguageDescription.of({name: "cpp", alias: ["c++", "cc", "hpp", "cxx"], load: legacy(cpp)}),
  LanguageDescription.of({name: "java", load: legacy(java)}),
  LanguageDescription.of({name: "kotlin", alias: ["kt", "kts"], load: legacy(kotlin)}),
  LanguageDescription.of({name: "objc", alias: ["objectivec", "objective-c", "m"], load: legacy(objectiveC)}),
  LanguageDescription.of({name: "csharp", alias: ["cs", "c#"], load: legacy(csharp)}),
  LanguageDescription.of({name: "scala", load: legacy(scala)}),
  LanguageDescription.of({name: "dart", load: legacy(dart)}),
  LanguageDescription.of({name: "r", load: legacy(r)}),
  LanguageDescription.of({name: "julia", alias: ["jl"], load: legacy(julia)}),
  LanguageDescription.of({name: "haskell", alias: ["hs"], load: legacy(haskell)}),
  LanguageDescription.of({name: "erlang", alias: ["erl"], load: legacy(erlang)}),
  LanguageDescription.of({name: "scheme", alias: ["lisp", "racket", "clj", "clojure"], load: legacy(scheme)}),
  LanguageDescription.of({name: "powershell", alias: ["ps1"], load: legacy(powerShell)}),
  LanguageDescription.of({name: "dockerfile", alias: ["docker"], load: legacy(dockerFile)}),
  LanguageDescription.of({name: "diff", alias: ["patch"], load: legacy(diff)}),
  LanguageDescription.of({name: "nginx", load: legacy(nginx)}),
  LanguageDescription.of({name: "properties", alias: ["ini", "conf", "env"], load: legacy(properties)}),
  LanguageDescription.of({name: "protobuf", alias: ["proto"], load: legacy(protobuf)}),
  LanguageDescription.of({name: "groovy", alias: ["gradle"], load: legacy(groovy)}),
];
