// Finds words a player might read that do not go through t(), tr() or tn() (src/text/t.ts).
//   node tools/textscan.mjs [path fragment] [--files] [--all]
// It reads the source, so it finds a sentence nobody has seen on a screen yet. What it cannot know is
// whether a word on its own is a name in the code: those it leaves to the pseudo-language, which finds
// them on the screen (tools/langcheck.mjs).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (d) => readdirSync(d).flatMap((f) => { const p = resolve(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : []; });

/** Not for the player: the harness, the words themselves, and what is only ever drawn as a picture of a brand. */
const APART = [
    /src\/harness\.ts$/, /src\/capture\.ts$/, /src\/text\//, /src\/debug\//, /src\/platform\/mock\.ts$/,
    // materials and shaders have names, and nobody reads them
    /src\/engine\//, /src\/characters\//,
    // the names of keys and of pad buttons, as they are printed on the keys and the pads
    /src\/core\/(input|keyNames)\.ts$/,
    // paint on the place itself: the Games' own signs, and what people from nineteen countries have written on their bed-sheets
    /src\/world\//,
];
/** Calls whose words are for the machine. */
const MACHINE = /^(querySelector|querySelectorAll|closest|matches|getElementById|addEventListener|removeEventListener|createElement|createElementNS|setAttribute|getAttribute|removeAttribute|hasAttribute|toggleAttribute|setProperty|removeProperty|getPropertyValue|add|remove|toggle|contains|report|warn|error|log|info|debug|Error|TypeError|RangeError|matchMedia|getContext|toonMaterial|build|DynamicTexture|Mesh|TransformNode|StandardMaterial|Texture|CreateGround|CreatePlane|CreateBox|CreateCylinder|CreateDisc|CreateSphere|CreateTorus|CreateTube|getTransformNodeByName|getMeshByName|play|playBand|playMusic|setExpression|comic|burst|hex|FromHexString|sample|split|join|includes|startsWith|endsWith|indexOf|replace|replaceAll|match|test|exec|getItem|setItem|removeItem|fetch|supports|toBlob|toDataURL|DateTimeFormat|NumberFormat|PluralRules|localeCompare|addUniform|fillStyle|load|register|RegisterMaterialPlugin|MaterialPluginBase|ShaderMaterial|PostProcess|Worker|URL|Function|keyframes|animate|dispatchEvent|KeyboardEvent|CustomEvent|Event|canPlayType|isTypeSupported|clip|pose|overlay|glyph|kitText|raw|logDecision|bump|credit|getExtension)$/;
/** Calls whose words are for the player, and translated. What is put in by name must be marked too. */
const SAID = /^(t|say|tr|tn)$/;
/** Properties whose words are for the machine. */
const FIELD = /^(id|class|className|icon|mark|kind|type|style|key|code|src|href|d|viewBox|html|font|color|colour|fill|stroke|event|theme|venue|unit|role|for|autocomplete|inputmode|rel|target|mode|state|phase|anchor|align|cssText|textAlign|textBaseline|fillStyle|strokeStyle|filter|transform|transition|animation|gridTemplateColumns|background|name_|tag|noise|expression|clip|scope|lineJoin|lineCap|format|codec|mime|shape|hair|top|bottom|face|skin)$/;

function machine(node) {
    for (let at = node, up = node.parent; up; at = up, up = up.parent) {
        if (ts.isImportDeclaration(up) || ts.isExportDeclaration(up) || ts.isLiteralTypeNode(up) || ts.isTypeNode(up) || ts.isExternalModuleReference(up)) return true;
        if (ts.isCaseClause(up) && up.expression === at) return true;
        if (ts.isElementAccessExpression(up) && up.argumentExpression === at) return true;
        if (ts.isPropertyAssignment(up)) {
            if (up.name === at) return true;
            const key = ts.isIdentifier(up.name) || ts.isStringLiteral(up.name) ? up.name.text : "";
            if (FIELD.test(key) || /^(data-|aria-(?!label|description)|--)/.test(key)) return true;
        }
        if (ts.isBinaryExpression(up)) {
            const op = up.operatorToken.kind;
            if ([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.InKeyword].includes(op)) return true;
            if (op === ts.SyntaxKind.EqualsToken && up.right === at && ts.isPropertyAccessExpression(up.left) && FIELD.test(up.left.name.text)) return true;
        }
        if (ts.isCallExpression(up) || ts.isNewExpression(up)) {
            if (up.expression === at) return false;
            const f = ts.isPropertyAccessExpression(up.expression) ? up.expression.name.text : ts.isIdentifier(up.expression) ? up.expression.text : ts.isImportTypeNode(up.expression) ? "import" : up.expression.kind === ts.SyntaxKind.ImportKeyword ? "import" : "";
            if (ts.isIdentifier(up.expression) && SAID.test(f) && (f === "tr" || up.arguments[f === "tn" ? 1 : 0] === at || (f === "tn" && up.arguments[2] === at))) return true;
            if (f === "import") return true;
            // (classList.toggle is the browser's; toggle("Shadows") is ours)
            // (a class name put in a list is the machine's; "Kinder timing" put in a set is somebody's to read)
            // (audio.play("clap") is the machine's; replay.play({ title }) puts a title on the screen)
            if (MACHINE.test(f) && !(f === "play" && ts.isObjectLiteralExpression(at)) && !(f === "add" && ts.isStringLiteralLike(node) && /^\p{Lu}.*\s/u.test(node.text)) && !(f === "toggle" && ts.isIdentifier(up.expression)) && !(f === "setAttribute" && ["aria-label", "title", "placeholder"].includes(up.arguments?.[0]?.text) && at !== up.arguments[0])) return true;
            // the tag of h("div", …)
            if (f === "h" && up.arguments[0] === at) return true;
        }
        if (ts.isTemplateSpan(up) || ts.isTemplateExpression(up)) continue;
        if (ts.isBlock(up) || ts.isSourceFile(up)) return false;
    }
    return false;
}

const said = (node) => (ts.isTemplateExpression(node) ? node.head.text + node.templateSpans.map((s) => `{${s.expression.getText().slice(0, 40)}}${s.literal.text}`).join("") : node.text);
/** Would somebody read this? Two words, or one with a capital; not a colour, a path, a selector, or a list of class names. */
function readable(node) {
    const text = ts.isTemplateExpression(node) ? [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join("\u0001") : node.text;
    // (what follows a blank may start with a full stop: that is a sentence, not a selector)
    const plain = text.replace(/\u0001/g, " ").trim().replace(/^[.,:;!?·]\s+/, "");
    // a unit on its own, or on a number: they are not the same letters everywhere ("13,20 с")
    if (/^ (s|m|kg|km\/h)$|^\d+(×\d+)? ?(m|kg)$/.test(text)) return true;
    if (/\d \p{L}{2,} \d/u.test(plain)) return true; // "9 or 10"
    if (!/\p{L}{2}/u.test(plain) && !/\u0001\s?[a-z]{1,2}\b|\bof\b/.test(text)) return false;
    if (/^(ico|pad|keycap|key|stamp|tk|sofa)( |$)/.test(plain) || /\.(json|webm|mp4|png)$|\u0001px$/.test(text) || (/\u0001/.test(text) && /^[a-z:_-]*(\u0001[a-z:_-]*)+$/i.test(text.trim()) && !/\u0001[a-z]{1,2}$/.test(text))) return false;
    if (/^[#/<@]|^\.(?!\.\.)|^data:|^(rgba?|hsla?|calc|var|url|linear-gradient|radial-gradient|translate|rotate|scale|M\d|-?\d+(px|vh|vw|%))/.test(plain)) return false;
    if (/\b(vec[234]|float) \w/.test(text) || /^(Arrow(Up|Down|Left|Right)|Key[A-Z]|(Shift|Control)(Left|Right)|Numpad\w+)$/.test(text)) return false;
    if (/^[a-z][\w-]*$|^[a-z]+([A-Z]\w*)+$|^[A-Z0-9_]+$/.test(plain) && !/\u0001/.test(text)) return false;
    if (/^[\w-]+(\.[\w-]+)+$|^\w+:\w+$|https?:|=>|\{\}|;\s*$/.test(plain)) return false;
    if (/^[a-z][\w-]*( [a-z][\w-]*)*$/.test(plain) && /-/.test(plain)) return false;
    return /\p{Lu}\p{L}/u.test(plain) || /\p{L}+[,’']?\s+\p{L}+/u.test(plain) || /\u0001/.test(text);
}

/** "// not to be translated" on a line, or on the one before it, or "// from here on, not to be translated" … "// to here". */
const marks = new Map();
function marked(node) {
    const file = node.getSourceFile();
    if (!marks.has(file)) {
        let apart = false;
        marks.set(file, file.text.split("\n").map((line, i, all) => {
            if (/\/\/.*from here on, not to be translated/.test(line)) apart = true;
            else if (/\/\/ to here/.test(line)) apart = false;
            return apart || /\/\/.*not to be translated/.test(line) || /^\s*\/\/.*not to be translated/.test(all[i - 1] ?? "");
        }));
    }
    return marks.get(file)[file.getLineAndCharacterOfPosition(node.getStart()).line];
}

/** Is this piece of the source something to translate that nothing translates? */
export const candidate = (node) => (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) && readable(node) && !machine(node) && !marked(node);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
/** Looked up while the file is being read, which is before anybody has said which language: it would stay English for good. (`tr` it, and look it up where it is shown.) */
const early = (node) => {
    if (!ts.isCallExpression(node) || !/^(t|tn|say|shown|loud|quiet|told|ordinal)$/.test(node.expression.getText())) return false;
    for (let p = node.parent; p; p = p.parent) if (ts.isFunctionLike(p) || (ts.isPropertyDeclaration(p) && !p.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword))) return false;
    return true;
};
const only = process.argv.slice(2).find((a) => !a.startsWith("--"));
let total = 0;
const perFile = [];
const late = [];
for (const file of walk(resolve(root, "src"))) {
    const name = relative(root, file);
    if (APART.some((r) => r.test(file)) || (only && !name.includes(only))) continue;
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const found = [];
    const soon = [];
    const visit = (node) => {
        if (early(node)) soon.push([source.getLineAndCharacterOfPosition(node.getStart()).line + 1, node.getText().slice(0, 70)]);
        // (the rivals' names are written as they write them, in any language)
        const named = /rivals\.ts$/.test(name) && node.parent && ts.isPropertyAssignment(node.parent) && node.parent.name.getText() === "name";
        if (candidate(node) && !named) {
            const { line } = source.getLineAndCharacterOfPosition(node.getStart());
            found.push([line + 1, said(node)]);
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    if (found.length) perFile.push([name, found]);
    total += found.length;
    for (const [line, text] of soon) late.push(`${name}:${line}: ${text}`);
}
perFile.sort((a, b) => b[1].length - a[1].length);
for (const [name, found] of perFile) {
    console.log(`${String(found.length).padStart(4)}  ${name}`);
    if (!process.argv.includes("--files")) for (const [line, text] of found) console.log(`        ${line}: ${text.replace(/\n/g, "⏎").slice(0, 160)}`);
}
console.log(total ? `${total} that no other language would see` : "every word goes through the translator");
if (late.length) console.log(`${late.length} looked up before anybody has chosen a language:\n  ${late.join("\n  ")}`);
process.exit(total || late.length ? 1 : 0);
}
