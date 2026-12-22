// Type-checks the game sources, and refuses a promise nobody is waiting for: an error inside one
// would vanish, or stop the frame loop. Write `await`, `return`, `.catch(...)` or, where it really
// can be left alone, `void`.
// The Babylon engine sources are pulled in through path aliases and are type-checked by the
// monorepo's own build with its own settings, so only files of our own are looked at here.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const config = ts.getParsedCommandLineOfConfigFile(resolve(root, "tsconfig.json"), { noEmit: true }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n")); } });
const program = ts.createProgram(config.fileNames, config.options);
const checker = program.getTypeChecker();
const own = program.getSourceFiles().filter((f) => /^(src|tests|desktop)\//.test(f.fileName.slice(root.length + 1)));
const problems = [...config.errors, ...program.getOptionsDiagnostics(), ...own.flatMap((f) => [...program.getSyntacticDiagnostics(f), ...program.getSemanticDiagnostics(f)])].map((d) => {
    const at = d.file ? `${d.file.fileName.slice(root.length + 1)}(${d.file.getLineAndCharacterOfPosition(d.start).line + 1}): ` : "";
    return `${at}error TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`;
});

for (const file of own) {
    (function look(node) {
        if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
            const call = node.expression;
            const type = checker.getTypeAtLocation(call);
            const handled = ts.isPropertyAccessExpression(call.expression) && (call.expression.name.text === "catch" || (call.expression.name.text === "then" && call.arguments.length > 1));
            if (!handled && [type, ...(type.isUnion() ? type.types : [])].some((t) => checker.getPropertyOfType(t, "then"))) problems.push(`${file.fileName.slice(root.length + 1)}(${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}): nobody waits for this promise: ${call.getText().slice(0, 80)}`);
        }
        ts.forEachChild(node, look);
    })(file);
}

if (problems.length) {
    console.log(problems.join("\n"));
    process.exit(1);
}
console.log(`typecheck: ${own.length} game sources OK`);
