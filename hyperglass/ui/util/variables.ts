import type { DirectiveVariable } from '~/types';

// A whole number in the one spelling the server accepts: ASCII digits, no leading zeros,
// no `-0`.
const INTEGER = /^(?:0|-?[1-9][0-9]{0,15})$/;

/** Whether the user types a variable's value, instead of picking it from a list. */
export function isFreeVariable(variable: DirectiveVariable): boolean {
  return variable.type === 'int' || variable.type === 'text';
}

/**
 * Whether `value` can be a value of `variable`, as far as the UI can tell.
 *
 * A select offers its options and a number has a range, within the numbers JavaScript holds
 * exactly, as on the server. A text variable is one word of limited length, and the server
 * alone knows its pattern, so the server has the last word on it.
 */
export function variableOffers(variable: DirectiveVariable, value: string): boolean {
  if (variable.type === 'int') {
    if (!INTEGER.test(value)) {
      return false;
    }
    const number = Number(value);
    const min = variable.min ?? 0;
    return (
      Number.isSafeInteger(number) &&
      number >= min &&
      (variable.max == null || number <= variable.max)
    );
  }
  if (variable.type === 'text') {
    // Characters, as the server counts them, not UTF-16 units.
    const { length } = Array.from(value);
    return (
      length > 0 &&
      (variable.max_length == null || length <= variable.max_length) &&
      !/\s/.test(value) &&
      !value.startsWith('-')
    );
  }
  return variable.options.some(option => option.value === value);
}
