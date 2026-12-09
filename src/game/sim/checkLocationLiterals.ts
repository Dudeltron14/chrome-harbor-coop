import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

function literalNumber(node: ts.Expression): number | undefined {
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) {
    return -Number(node.operand.text);
  }
  return undefined;
}

let violations = 0;
for (const directory of ['sim', 'modes', 'harness']) {
  const root = new URL(`../${directory}/`, import.meta.url);
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts')) continue;
    const path = fileURLToPath(new URL(file.replaceAll('\\', '/'), root));
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const lines = source.text.split(/\r?\n/);
    function visit(node: ts.Node): void {
      if (ts.isObjectLiteralExpression(node)) {
        const coordinates = new Map<string, number | undefined>();
        for (const property of node.properties) {
          if (ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) {
            coordinates.set(property.name.text, literalNumber(property.initializer));
          }
        }
        const x = coordinates.get('x');
        const z = coordinates.get('z');
        if (x !== undefined && z !== undefined && (x !== 0 || z !== 0)) {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
          const fixture = directory === 'harness' && lines[line].includes('// synthetic fixture');
          if (!fixture) {
            console.error(`${directory}/${file}:${line + 1} Use a Site Placement for literal world coordinates.`);
            violations++;
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}
if (violations) process.exitCode = 1;
