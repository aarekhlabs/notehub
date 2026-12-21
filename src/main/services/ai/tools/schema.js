// Small helpers for writing the JSON Schema of a tool's inputs.
const Ajv = require('ajv');
const ajv = new Ajv({ allErrors: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
const validators = new WeakMap();
const str = (description, extra) => ({ type: 'string', description, ...extra });
const num = (description, extra) => ({ type: 'number', description, ...extra });
const bool = (description) => ({ type: 'boolean', description });
const oneOf = (values, description) => ({ type: 'string', enum: values, description });
const arr = (items, description) => ({ type: 'array', items, description });
const obj = (properties, required = []) => ({ type: 'object', properties, required });

// Some providers cannot describe a free-form object, so the model may send it as JSON text. Turn that back into data
// before checking it. Works on the schema's top-level inputs and on the items of a list.
function coerceArgs(schema, args) {
  const out = { ...(args && typeof args === 'object' ? args : {}) };
  const parse = (v) => {
    if (typeof v !== 'string') return v;

    try {
      return JSON.parse(v);
    } catch (e) {
      return v;
    }
  };

  for (const [k, p] of Object.entries(schema.properties || {})) {
    if (out[k] === undefined) continue;

    if (p.type === 'object' || p.type === 'array') out[k] = parse(out[k]);

    if (p.type === 'array' && Array.isArray(out[k]) && p.items && p.items.type === 'object')
      out[k] = out[k].map(parse);
  }

  return out;
}

// Optional nulls mean "not supplied"; required text cannot be empty. No scalar coercion or input mutation.
function validationSchema(schema) {
  const out = { ...schema };

  if (schema.properties) {
    out.properties = {};
    const required = new Set(schema.required || []);

    for (const [key, value] of Object.entries(schema.properties)) {
      const property = validationSchema(value);

      if (required.has(key)) {
        if (property.type === 'string') property.minLength = Math.max(1, property.minLength || 0);

        out.properties[key] = property;
      } else out.properties[key] = { anyOf: [property, { type: 'null' }] };
    }
  }

  if (schema.items) out.items = validationSchema(schema.items);

  return out;
}

function check(schema, args) {
  const a = args && typeof args === 'object' ? args : {};

  for (const k of schema.required || []) if (a[k] === undefined || a[k] === null || a[k] === '') return 'Missing "' + k + '".';

  let validate = validators.get(schema);

  if (!validate) {
    validate = ajv.compile(validationSchema(schema));
    validators.set(schema, validate);
  }

  if (validate(a)) return '';

  // Ignore the null alternative's error, so a mistyped optional value reports its actual expected type.
  const error = validate.errors.find((e) => e.keyword !== 'anyOf' && !(e.keyword === 'type' && e.params.type === 'null'));
  const parts = error.instancePath.split('/').slice(1).map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));

  if (error.keyword === 'required') parts.push(error.params.missingProperty);

  const where = parts.join('.') || 'input';

  if (error.keyword === 'required' || (error.keyword === 'minLength' && error.params.limit === 1))
    return 'Missing "' + where + '".';

  if (error.keyword === 'type') {
    const expected = { string: 'text', number: 'a number', integer: 'an integer', boolean: 'true or false', array: 'a list', object: 'an object' };
    return '"' + where + '" must be ' + (expected[error.params.type] || error.params.type) + '.';
  }

  if (error.keyword === 'enum') return '"' + where + '" must be one of: ' + error.params.allowedValues.join(', ') + '.';

  return '"' + where + '" ' + error.message + '.';
}

module.exports = { str, num, bool, oneOf, arr, obj, check, coerceArgs };
