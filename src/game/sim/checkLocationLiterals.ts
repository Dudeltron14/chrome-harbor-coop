import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * Hard Rule #6 guardrail (`npm run verify:locations`): world locations in sim/, modes/ and harness/ must come from
 * Site Placements, not literal coordinates. Flags, for any numeric literal larger than 1 in magnitude:
 *   - object literals with `x` and `z` where either is a literal   ({ x: 120, z: 12 } or { x: 120, z: base.z })
 *   - `new Vector3(x, y, z)` / `.set(x, y, z)` with a literal x or z
 *   - assignments to a lone `.x` / `.z`                              (car.pos.x = 120)
 * Values within ±1 stay allowed (zeros, unit and axis vectors, fractions), and harness lines marked
 * `// synthetic fixture` are test-only offsets.
 */

function literalNumber(node: ts.Node): number | undefined {
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) {
    return -Number(node.operand.text);
  }
  return undefined;
}

/** A literal that could be a world coordinate: anything bigger than a unit direction or a fraction */
const isLocationLiteral = (node: ts.Node | undefined): boolean => {
  const value = node && literalNumber(node);
  return value !== undefined && Math.abs(value) > 1;
};

let violations = 0;
for (const directory of ['sim', 'modes', 'harness']) {
  const root = new URL(`../${directory}/`, import.meta.url);
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts')) continue;
    const path = fileURLToPath(new URL(file.replaceAll('\\', '/'), root));
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const lines = source.text.split(/\r?\n/);
    const report = (node: ts.Node, what: string) => {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      if (directory === 'harness' && lines[line].includes('// synthetic fixture')) return;
      console.error(`${directory}/${file}:${line + 1} ${what}: use a Site Placement for world locations.`);
      violations++;
    };
    function visit(node: ts.Node): void {
      if (ts.isObjectLiteralExpression(node)) {
        const coordinates = new Map<string, ts.Expression>();
        for (const property of node.properties) {
          if (ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) {
            coordinates.set(property.name.text, property.initializer);
          }
        }
        if (coordinates.has('x') && coordinates.has('z') && (isLocationLiteral(coordinates.get('x')) || isLocationLiteral(coordinates.get('z')))) {
          report(node, 'Literal x/z coordinate');
        }
      } else if ((ts.isNewExpression(node) || ts.isCallExpression(node)) && node.arguments?.length === 3) {
        const callee = node.expression;
        const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
        if ((name === 'Vector3' || name === 'set') && (isLocationLiteral(node.arguments[0]) || isLocationLiteral(node.arguments[2]))) {
          report(node, `Literal ${name}(x, y, z)`);
        }
      } else if (
        ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left) && (node.left.name.text === 'x' || node.left.name.text === 'z') &&
        isLocationLiteral(node.right)
      ) {
        report(node, `Literal .${node.left.name.text} assignment`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}
if (violations) process.exitCode = 1;
