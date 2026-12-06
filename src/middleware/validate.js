import { badRequest } from '../utils/httpError.js';
import { parseIsoDate } from '../utils/dates.js';
import { isEmail, isPhMobile, normalizeEmail, normalizePhone, passwordProblem } from '../utils/validators.js';

// Request validation middleware. Each route declares what it accepts:
//
//   validate({ body: { checkIn: { type: 'date', required: true, label: 'Check-in' } } })
//
// and this middleware:
//   • rejects the request with 400 and a message naming the field when something is wrong
//   • converts query-string numbers ("3") into real numbers
//   • keeps ONLY the declared fields, so a request can't sneak in extra
//     ones like { "role": "owner" } or { "totalAmount": 1 }
//
// The cleaned values land on req.valid.body / req.valid.query / req.valid.params.

function checkField(value, rule) {
  const label = rule.label;
  switch (rule.type) {
    case 'string': {
      if (typeof value !== 'string') return { error: `${label} must be text.` };
      const text = value.trim();
      if (rule.required && text.length === 0) return { error: `${label} is required.` };
      if (rule.min && text.length < rule.min) return { error: `${label} must be at least ${rule.min} characters.` };
      if (rule.max && text.length > rule.max) return { error: `${label} must be ${rule.max} characters or fewer.` };
      return { value: text };
    }
    case 'int': {
      const number = typeof value === 'string' && /^-?\d+$/.test(value.trim()) ? Number(value) : value;
      if (!Number.isInteger(number)) return { error: `${label} must be a whole number.` };
      if (rule.min !== undefined && number < rule.min) return { error: `${label} must be at least ${rule.min}.` };
      if (rule.max !== undefined && number > rule.max) return { error: `${label} must be at most ${rule.max}.` };
      return { value: number };
    }
    case 'date':
      return parseIsoDate(value) ? { value } : { error: `${label} must be a valid date (YYYY-MM-DD).` };
    case 'enum':
      return rule.values.includes(value) ? { value } : { error: `${label} must be one of: ${rule.values.join(', ')}.` };
    case 'email':
      return typeof value === 'string' && isEmail(value.trim()) ? { value: normalizeEmail(value) } : { error: 'Enter a valid email address.' };
    case 'phone':
      return isPhMobile(value) ? { value: normalizePhone(value) } : { error: 'Enter a valid PH mobile number, e.g. 09171234567 or +639171234567.' };
    case 'password': {
      const problem = passwordProblem(value);
      return problem ? { error: problem } : { value };
    }
    case 'boolean':
      if (typeof value === 'boolean') return { value };
      if (value === 'true' || value === 'false') return { value: value === 'true' };
      return { error: `${label} must be true or false.` };
    case 'stringList': {
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return { error: `${label} must be a list of text.` };
      const items = value.map((item) => item.trim()).filter(Boolean);
      if (rule.max && items.length > rule.max) return { error: `${label} can have at most ${rule.max} items.` };
      return { value: items };
    }
    default:
      throw new Error(`Unknown validation type "${rule.type}"`);
  }
}

function validateSection(input = {}, schema) {
  const cleaned = {};
  const fields = {};
  for (const [name, rule] of Object.entries(schema)) {
    const value = input[name];
    const missing = value === undefined || value === null || value === '';
    if (missing) {
      if (rule.required) fields[name] = `${rule.label} is required.`;
      continue;
    }
    const result = checkField(value, rule);
    if (result.error) fields[name] = result.error;
    else cleaned[name] = result.value;
  }
  return { cleaned, fields };
}

export function validate(schemas) {
  return (req, res, next) => {
    req.valid = {};
    const allFields = {};
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const { cleaned, fields } = validateSection(req[part], schemas[part]);
      req.valid[part] = cleaned;
      Object.assign(allFields, fields);
    }
    const problems = Object.values(allFields);
    if (problems.length > 0) {
      // The first message for the toast; every field's message so forms can mark each input.
      return next(badRequest(problems[0], allFields));
    }
    next();
  };
}

/** The `:id` route parameter, used on nearly every route. */
export const idParam = { id: { type: 'int', required: true, min: 1, label: 'ID' } };
