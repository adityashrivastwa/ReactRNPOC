// shared/LoginForm.jsx
import React from "react";

export function LoginForm({
  email,
  password,
  onEmailChange,
  onPasswordChange,
  onSubmit,
}) {
  return (
    <div className="container">
      <span>Login</span>

      <div>
        <input
          className="input"
          value={email}
          placeholder="Email"
          onChange={onEmailChange} // will become onChangeText in RN
        />
      </div>

      <div>
        <input
          className="input"
          value={password}
          placeholder="Password"
          onChange={onPasswordChange} // will become onChangeText in RN
        />
      </div>

      <button className="btn" onClick={onSubmit}>
        <span>Submit</span>
      </button>
    </div>
  );
}
