const t = require("@babel/types");

module.exports = function webToNative() {
  return {
    visitor: {
      JSXOpeningElement(path) {
        const opening = path.node;
        const tag = opening.name.name;

        let styleItems = [];
        const newAttrs = [];

        opening.attributes.forEach((attr) => {
          if (!attr.name) return newAttrs.push(attr);
          const name = attr.name.name;

          // Convert onClick -> onPress
          if (name === "onClick") {
            attr.name.name = "onPress";
            return newAttrs.push(attr);
          }

          // Merge className into style array
          if (name === "className" && attr.value?.type === "StringLiteral") {
            const classes = attr.value.value.split(/\s+/);
            classes.forEach((cls) =>
              styleItems.push(
                t.memberExpression(t.identifier("styles"), t.identifier(cls))
              )
            );
            return; // remove className
          }

          // Merge JSX style object
          if (name === "style" && attr.value.type === "JSXExpressionContainer") {
            if (t.isObjectExpression(attr.value.expression)) {
              styleItems.push(attr.value.expression); // merge existing object
              return;
            }
          }

          // Remove width/height/borderRadius attributes on Image
          if (["width", "height", "borderRadius"].includes(name)) {
            return;
          }

          // Keep other props
          newAttrs.push(attr);
        });

        // Convert img → Image with source={{uri:""}}
        if (tag === "img") {
          const srcAttr = opening.attributes.find(a => a.name?.name === "src");
          opening.name.name = "Image";

          if (srcAttr?.value?.value) {
            newAttrs.push(
              t.jsxAttribute(
                t.jsxIdentifier("source"),
                t.jsxExpressionContainer(
                  t.objectExpression([
                    t.objectProperty(
                      t.identifier("uri"),
                      t.stringLiteral(srcAttr.value.value)
                    )
                  ])
                )
              )
            );
          }
        }

        // Merge final style array if any styles exist
        if (styleItems.length > 0) {
          // Check if style already exists
          const existing = newAttrs.find(a => a.name?.name === "style");

          if (existing && existing.value.type === "JSXExpressionContainer" && t.isArrayExpression(existing.value.expression)) {
            // merge into existing
            existing.value.expression.elements.push(...styleItems);
          } else {
            // create new array style
            newAttrs.push(
              t.jsxAttribute(
                t.jsxIdentifier("style"),
                t.jsxExpressionContainer(t.arrayExpression(styleItems))
              )
            );
          }
        }

        opening.attributes = newAttrs;
      },
    },
  };
};
