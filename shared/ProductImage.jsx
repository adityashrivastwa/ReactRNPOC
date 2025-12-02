import React from "react";

export default function ProductImage() {
  function sayHello() {
    console.log("Hello from shared");
  }

  const title = "Sample";

  return (
    <img
      src="https://picsum.photos/300"
      className="heroImage big"
      style={{ borderRadius: 12, height: 200, width: 300 }}
      onClick={sayHello}
    />
  );
}