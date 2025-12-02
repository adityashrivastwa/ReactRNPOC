import React from "react";

export const Button = ({ label, onClick }) => {
  return (
    <button className="btn" onClick={onClick}>
      <span>{label}</span>
    </button>
  );
};