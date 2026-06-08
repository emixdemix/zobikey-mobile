let enabled = false;

export function setTwoFactorEnabled(value: boolean) {
  enabled = value;
}

export function isTwoFactorEnabled() {
  return enabled;
}
