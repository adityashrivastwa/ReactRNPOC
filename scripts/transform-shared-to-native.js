const fs = require("fs");
const path = require("path");
const babel = require("@babel/core");
const traverse = require("@babel/traverse").default;
const t = require("@babel/types");
const generate = require("@babel/generator").default;

const rootDir = process.cwd();
const sharedDir = path.join(rootDir, "shared");
const outDir = path.join(rootDir, "RNSharedApp", "src", "components");

// Ensure output folder exists
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

// Walk recursive
function walk(dir, cb) {
  fs.readdirSync(dir).forEach((name) => {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, cb);
    else cb(full);
  });
}

// convert inline style string  e.g. "width:100px;height:20px"
function convertInlineStyle(str) {
  const obj = {};
  str.split(";").forEach((rule) => {
    const [keyRaw, valRaw] = rule.split(":");
    if (!keyRaw || !valRaw) return;

    const key = keyRaw.trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    let value = valRaw.trim();
    if (value.endsWith("px")) value = value.slice(0, -2);

    const num = Number(value);
    obj[key] = isNaN(num) ? value : num;
  });
  return obj;
}

function transformFile(filePath) {
  if (!filePath.endsWith(".jsx")) return;

  const fileName = path.basename(filePath);

  // Skip remoteEntry
  if (/^remoteEntry\./i.test(fileName)) {
    console.log(`⏭ Skipping remoteEntry: ${fileName}`);
    return;
  }

  const outPath = path.join(outDir, fileName);

  // Do NOT overwrite existing RN components
  if (fs.existsSync(outPath)) {
    console.log(`⏭ Skipping existing RN component: ${fileName}`);
    return;
  }

  const src = fs.readFileSync(filePath, "utf8");

  const ast = babel.parseSync(src, {
    sourceType: "module",
    plugins: ["@babel/plugin-syntax-jsx"],
  });

  const classNamesUsed = new Set();
  let needsStyleSheet = false;

  traverse(ast, {
    JSXElement(path) {
      const opening = path.node.openingElement;
      if (!t.isJSXIdentifier(opening.name)) return;

      const tag = opening.name.name;
      const tagMap = {
        div: "View",
        span: "Text",
        p: "Text",
        input: "TextInput",
        button: "TouchableOpacity",
        img: "Image",
        ul: "FlatList",
      };

      if (tagMap[tag]) {
        opening.name.name = tagMap[tag];
        if (path.node.closingElement) {
          path.node.closingElement.name.name = tagMap[tag];
        }
      }

      // init per-element scratch storage
      if (!opening._sizeStyles) opening._sizeStyles = {};
      if (!opening._styleParts) opening._styleParts = [];
    },

    JSXAttribute(attrPath) {
      if (!t.isJSXIdentifier(attrPath.node.name)) return;
      const name = attrPath.node.name.name;
      const opening = attrPath.parent;
      const tagName = t.isJSXIdentifier(opening.name)
        ? opening.name.name
        : null;

      // Events
      if (name === "onClick") {
        attrPath.node.name.name = "onPress";
      }

      // className => style={[styles.foo, styles.bar]}
      if (name === "className" && t.isStringLiteral(attrPath.node.value)) {
        const classes = attrPath.node.value.value.trim().split(/\s+/);
        needsStyleSheet = true;
        classes.forEach((c) => classNamesUsed.add(c));

        attrPath.node.name.name = "style";
        attrPath.node.value = t.jsxExpressionContainer(
          t.arrayExpression(
            classes.map((c) =>
              t.memberExpression(t.identifier("styles"), t.identifier(c))
            )
          )
        );
        return;
      }

      // inline style string (not our React object one)
      if (name === "style" && t.isStringLiteral(attrPath.node.value)) {
        const obj = convertInlineStyle(attrPath.node.value.value);
        attrPath.node.value = t.jsxExpressionContainer(
          t.objectExpression(
            Object.entries(obj).map(([k, v]) =>
              t.objectProperty(
                t.identifier(k),
                typeof v === "number"
                  ? t.numericLiteral(v)
                  : t.stringLiteral(v)
              )
            )
          )
        );
        return;
      }

      // Image src -> source={{uri}}
      if (tagName === "Image" && name === "src") {
        attrPath.node.name.name = "source";
        attrPath.node.value = t.jsxExpressionContainer(
          t.objectExpression([
            t.objectProperty(
              t.identifier("uri"),
              t.stringLiteral(attrPath.node.value.value)
            ),
          ])
        );
        return;
      }

      // collect width/height/borderRadius (if they exist as attributes)
      if (["width", "height", "borderRadius"].includes(name)) {
        opening._sizeStyles[name] = Number(attrPath.node.value.value);
        attrPath.remove();
        return;
      }

      // capture original style expression (React object) and remove it:
      // this is for things like style={{ borderRadius: 12, height: 200, width: 300 }}
      if (name === "style" && t.isJSXExpressionContainer(attrPath.node.value)) {
        opening._styleParts.push(attrPath.node.value.expression);
        attrPath.remove();
        return;
      }
    },

    JSXOpeningElement: {
      exit(openingPath) {
        const opening = openingPath.node;
        const styleArray = [];

        // 1) merge existing style prop created from className
        const existingIndex = opening.attributes.findIndex(
          (attr) =>
            t.isJSXAttribute(attr) &&
            t.isJSXIdentifier(attr.name) &&
            attr.name.name === "style"
        );

        if (existingIndex !== -1) {
          const existingAttr = opening.attributes[existingIndex];
          if (
            existingAttr.value &&
            t.isJSXExpressionContainer(existingAttr.value)
          ) {
            const expr = existingAttr.value.expression;
            if (t.isArrayExpression(expr)) {
              expr.elements.forEach((el) => {
                if (el) styleArray.push(el);
              });
            } else {
              styleArray.push(expr);
            }
          }
          // remove old style attr (so we end up with only one)
          opening.attributes.splice(existingIndex, 1);
        }

        // 2) add any captured style objects (from inline React style)
        if (opening._styleParts && opening._styleParts.length > 0) {
          styleArray.push(...opening._styleParts);
        }

        // 3) add any numeric size styles (width/height/borderRadius props)
        if (opening._sizeStyles && Object.keys(opening._sizeStyles).length > 0) {
          styleArray.push(
            t.objectExpression(
              Object.entries(opening._sizeStyles).map(([k, v]) =>
                t.objectProperty(t.identifier(k), t.numericLiteral(v))
              )
            )
          );
        }

        // 4) finally write the merged style prop
        if (styleArray.length > 0) {
          opening.attributes.push(
            t.jsxAttribute(
              t.jsxIdentifier("style"),
              t.jsxExpressionContainer(t.arrayExpression(styleArray))
            )
          );
        }
      },
    },

    Program: {
      exit(path) {
        // clean existing imports of react / react-native
        path.node.body = path.node.body.filter(
          (n) =>
            !(
              t.isImportDeclaration(n) &&
              (n.source.value === "react" || n.source.value === "react-native")
            )
        );

        // add clean imports at top
        path.node.body.unshift(
          t.importDeclaration(
            [
              t.importSpecifier(t.identifier("View"), t.identifier("View")),
              t.importSpecifier(t.identifier("Text"), t.identifier("Text")),
              t.importSpecifier(t.identifier("Image"), t.identifier("Image")),
              t.importSpecifier(
                t.identifier("TouchableOpacity"),
                t.identifier("TouchableOpacity")
              ),
              t.importSpecifier(
                t.identifier("TextInput"),
                t.identifier("TextInput")
              ),
              t.importSpecifier(
                t.identifier("FlatList"),
                t.identifier("FlatList")
              ),
              t.importSpecifier(
                t.identifier("StyleSheet"),
                t.identifier("StyleSheet")
              ),
            ],
            t.stringLiteral("react-native")
          )
        );

        path.node.body.unshift(
          t.importDeclaration(
            [t.importDefaultSpecifier(t.identifier("React"))],
            t.stringLiteral("react")
          )
        );

        // generate StyleSheet stub if any className used
        if (needsStyleSheet && classNamesUsed.size > 0) {
          const styleProps = Array.from(classNamesUsed).map((name) =>
            t.objectProperty(t.identifier(name), t.objectExpression([]))
          );

          path.node.body.push(
            t.variableDeclaration("const", [
              t.variableDeclarator(
                t.identifier("styles"),
                t.callExpression(
                  t.memberExpression(
                    t.identifier("StyleSheet"),
                    t.identifier("create")
                  ),
                  [t.objectExpression(styleProps)]
                )
              ),
            ])
          );
        }
      },
    },
  });

  const { code } = generate(ast, { jsescOption: { minimal: true } });

  fs.writeFileSync(outPath, code, "utf8");
  console.log(`✨ Converted → ${fileName}`);
}

function run() {
  console.log(`🚀 Transforming shared components from ${sharedDir}`);
  walk(sharedDir, transformFile);
  console.log("🏁 Done.");
}

run();
