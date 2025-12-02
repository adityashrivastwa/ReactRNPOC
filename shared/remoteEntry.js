
// Email validation regex
function validateEmail(email) {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(email);
}

// Password validation: at least 8 characters + 1 special symbol
function validatePassword(password) {
  const hasMin = password.length >= 8;
  const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(password);
  return hasMin && hasSpecial;
}

// Validate both
function validateCredentials(email, password) {
  return validateEmail(email) && validatePassword(password);
}

const auth = {
  validateEmail,
  validatePassword,
  validateCredentials,
};

// ---------- EXPORT REGISTRY ----------
module.exports = {
  auth,
};

