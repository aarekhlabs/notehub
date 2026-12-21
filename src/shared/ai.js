// AI providers: how to talk to each one. Pure code (no network, no Electron), so it can be tested.
//
// The app keeps one neutral "transcript" and each provider adapter turns it into that provider's request and reads the reply:
//   { role: 'user', text }
//   { role: 'assistant', text, calls: [{ id, name, args, raw? }] }
//   { role: 'tool', results: [{ id, name, content, error }] }
// A tool is { name, description, schema } where schema is a JSON Schema object.
(function (g, f) {
  var m = f();

  if (typeof module === 'object' && module.exports) module.exports = m;
  else {
    g.NH = g.NH || {};
    g.NH.ai = m;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Interface text goes through the shared translation core (src/shared/i18n.js).
  var tr = typeof module === 'object' && module.exports ? require('./i18n').tr : function (t, v) { return self.NH.i18nCore.tr(t, v); };
  var PROVIDERS = [
    { id: 'anthropic', name: 'Anthropic (Claude)', base: 'https://api.anthropic.com', keyOptional: false },
    { id: 'openai', name: 'OpenAI', base: 'https://api.openai.com/v1', keyOptional: false },
    {
      id: 'gemini',
      name: 'Google (Gemini)',
      base: 'https://generativelanguage.googleapis.com/v1beta',
      keyOptional: false
    },
    {
      id: 'compatible',
      name: 'OpenAI-compatible (Ollama, LM Studio, others)',
      base: 'http://localhost:11434/v1',
      keyOptional: true
    }
  ];
  // Written to settings the first time. Providers are only used when chosen in `active`; one at a time.
  var DEFAULTS = {
    active: null,
    providers: {
      anthropic: { model: '' },
      openai: { model: '' },
      gemini: { model: '' },
      compatible: { model: '', baseUrl: 'http://localhost:11434/v1' }
    },
    writeMode: 'ask-risky',
    context: 'page',
    history: 'workspace',
    mcp: { enabled: false, port: 7842 }
  };
  var WRITE_MODES = ['ask-risky', 'ask-all', 'read-only'];
  var CONTEXT_MODES = ['page', 'page-only', 'none'];
  var HISTORY_MODES = ['workspace', 'session', 'none'];

  function provider(id) {
    for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i];

    return null;
  }
  // A provider is set up when it has a model and either a saved key or no need for one.
  // s: { keyOptional, hasKey, model } as status() reports it.
  function configured(s) {
    return !!(s && String(s.model || '').trim() && (s.hasKey || s.keyOptional));
  }
  // Settings with defaults filled in. Unknown values fall back to the defaults.
  function normalize(ai) {
    ai = ai || {};
    var out = {
      active: provider(ai.active) ? ai.active : null,
      providers: {},
      writeMode: WRITE_MODES.indexOf(ai.writeMode) >= 0 ? ai.writeMode : DEFAULTS.writeMode,
      context: CONTEXT_MODES.indexOf(ai.context) >= 0 ? ai.context : DEFAULTS.context,
      history: HISTORY_MODES.indexOf(ai.history) >= 0 ? ai.history : DEFAULTS.history,
      mcp: Object.assign({}, DEFAULTS.mcp, ai.mcp || {})
    };
    PROVIDERS.forEach(function (p) {
      out.providers[p.id] = Object.assign({}, DEFAULTS.providers[p.id], (ai.providers || {})[p.id] || {});
    });
    out.mcp.port = Math.max(1024, Math.min(65535, Number(out.mcp.port) || DEFAULTS.mcp.port));
    out.mcp.enabled = !!out.mcp.enabled;
    return out;
  }
  // Merge a partial change into the settings (providers and mcp are merged one level down).
  function merge(current, patch) {
    var cur = normalize(current),
      p = patch || {},
      next = Object.assign({}, cur, p);
    next.providers = Object.assign({}, cur.providers);
    Object.keys(p.providers || {}).forEach(function (id) {
      next.providers[id] = Object.assign({}, cur.providers[id], p.providers[id]);
    });
    next.mcp = Object.assign({}, cur.mcp, p.mcp || {});
    return normalize(next);
  }

  function parseArgs(text) {
    if (text && typeof text === 'object') return text;

    try {
      return JSON.parse(text || '{}');
    } catch (e) {
      return {};
    }
  }
  function mergeSameRole(list) {
    var out = [];
    list.forEach(function (m) {
      var last = out[out.length - 1];

      if (last && last.role === m.role) last.parts = last.parts.concat(m.parts);
      else out.push({ role: m.role, parts: m.parts.slice() });
    });
    return out;
  }

  // ---- Anthropic
  function anthropicRequest(o) {
    var list = [];
    o.transcript.forEach(function (t) {
      if (t.role === 'user') {
        var userParts = t.text || !(t.images || []).length ? [{ type: 'text', text: t.text }] : [];
        (t.images || []).forEach(function (image) {
          userParts.push({ type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data } });
        });
        list.push({ role: 'user', parts: userParts });
      }
      else if (t.role === 'assistant') {
        var parts = [];

        if (t.text) parts.push({ type: 'text', text: t.text });

        (t.calls || []).forEach(function (c) {
          parts.push({ type: 'tool_use', id: c.id, name: c.name, input: c.args || {} });
        });

        if (parts.length) list.push({ role: 'assistant', parts: parts });
      } else
        list.push({
          role: 'user',
          parts: t.results.map(function (r) {
            return { type: 'tool_result', tool_use_id: r.id, content: r.content, is_error: !!r.error };
          })
        });
    });
    var body = {
      model: o.model,
      max_tokens: o.maxTokens || 4096,
      system: o.system,
      messages: mergeSameRole(list).map(function (m) {
        return { role: m.role, content: m.parts };
      })
    };

    if (o.tools.length)
      body.tools = o.tools.map(function (t) {
        return { name: t.name, description: t.description, input_schema: t.schema };
      });

    return {
      url: (o.baseUrl || provider('anthropic').base).replace(/\/+$/, '') + '/v1/messages',
      headers: { 'content-type': 'application/json', 'x-api-key': o.key, 'anthropic-version': '2023-06-01' },
      body: body
    };
  }
  function anthropicParse(j) {
    var text = [],
      calls = [];
    (j.content || []).forEach(function (b) {
      if (b.type === 'text' && b.text) text.push(b.text);
      else if (b.type === 'tool_use') calls.push({ id: b.id, name: b.name, args: b.input || {} });
    });
    var u = j.usage || {};
    return { text: text.join('\n'), calls: calls, usage: { input: u.input_tokens || 0, output: u.output_tokens || 0 } };
  }

  // ---- OpenAI and anything that speaks the same format (Ollama, LM Studio ...)
  function openaiRequest(o, id) {
    var messages = [{ role: 'system', content: o.system }];
    o.transcript.forEach(function (t) {
      if (t.role === 'user') {
        var content = t.text;
        if ((t.images || []).length) {
          content = t.text ? [{ type: 'text', text: t.text }] : [];
          t.images.forEach(function (image) {
            content.push({ type: 'image_url', image_url: { url: 'data:' + image.mime + ';base64,' + image.data } });
          });
        }
        messages.push({ role: 'user', content: content });
      }
      else if (t.role === 'assistant') {
        var m = { role: 'assistant', content: t.text || null };

        if ((t.calls || []).length)
          m.tool_calls = t.calls.map(function (c) {
            return { id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args || {}) } };
          });

        messages.push(m);
      } else
        t.results.forEach(function (r) {
          messages.push({ role: 'tool', tool_call_id: r.id, content: r.content });
        });
    });
    var body = { model: o.model, messages: messages },
      headers = { 'content-type': 'application/json' };

    if (o.tools.length)
      body.tools = o.tools.map(function (t) {
        return { type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } };
      });

    if (o.key) headers.authorization = 'Bearer ' + o.key;

    return {
      url: (o.baseUrl || provider(id).base).replace(/\/+$/, '') + '/chat/completions',
      headers: headers,
      body: body
    };
  }
  function openaiParse(j) {
    var msg = ((j.choices || [])[0] || {}).message || {},
      u = j.usage || {};
    return {
      text: typeof msg.content === 'string' ? msg.content : '',
      calls: (msg.tool_calls || []).map(function (c, i) {
        return { id: c.id || 'call_' + i, name: c.function.name, args: parseArgs(c.function.arguments) };
      }),
      usage: { input: u.prompt_tokens || 0, output: u.completion_tokens || 0 }
    };
  }

  // ---- Google Gemini
  var GEMINI_TYPES = { string: 'STRING', number: 'NUMBER', integer: 'INTEGER', boolean: 'BOOLEAN', array: 'ARRAY', object: 'OBJECT' };
  // Gemini accepts a subset of JSON Schema with upper-case types.
  function geminiSchema(s) {
    // Gemini rejects an object with no listed properties, so a free-form object is asked for as JSON text.
    // (The app parses it back; see coerceArgs in services/ai/tools/schema.js.)
    if (s.type === 'object' && !(s.properties && Object.keys(s.properties).length))
      return { type: 'STRING', description: (tr('{value} Give it as JSON text.', { value: (s.description || '') })).trim() };

    var out = { type: GEMINI_TYPES[s.type] || 'STRING' };

    if (s.description) out.description = s.description;

    if (s.enum) out.enum = s.enum.slice();

    if (s.items) out.items = geminiSchema(s.items);

    if (s.properties) {
      out.properties = {};
      Object.keys(s.properties).forEach(function (k) {
        out.properties[k] = geminiSchema(s.properties[k]);
      });
    }

    if (s.required && s.required.length) out.required = s.required.slice();

    return out;
  }
  function geminiRequest(o) {
    var list = [];
    o.transcript.forEach(function (t) {
      if (t.role === 'user') {
        var userParts = t.text || !(t.images || []).length ? [{ text: t.text }] : [];
        (t.images || []).forEach(function (image) {
          userParts.push({ inlineData: { mimeType: image.mime, data: image.data } });
        });
        list.push({ role: 'user', parts: userParts });
      }
      else if (t.role === 'assistant') {
        var parts = [];

        if (t.text) parts.push({ text: t.text });

        (t.calls || []).forEach(function (c) {
          parts.push(c.raw || { functionCall: { name: c.name, args: c.args || {} } });
        });

        if (parts.length) list.push({ role: 'model', parts: parts });
      } else
        list.push({
          role: 'user',
          parts: t.results.map(function (r) {
            return { functionResponse: { name: r.name, response: r.error ? { error: r.content } : { result: r.content } } };
          })
        });
    });
    var body = {
      systemInstruction: { parts: [{ text: o.system }] },
      contents: mergeSameRole(list).map(function (m) {
        return { role: m.role, parts: m.parts };
      })
    };

    if (o.tools.length)
      body.tools = [
        {
          functionDeclarations: o.tools.map(function (t) {
            var d = { name: t.name, description: t.description };

            if (t.schema && t.schema.properties && Object.keys(t.schema.properties).length)
              d.parameters = geminiSchema(t.schema);

            return d;
          })
        }
      ];

    return {
      url:
        (o.baseUrl || provider('gemini').base).replace(/\/+$/, '') +
        '/models/' +
        encodeURIComponent(o.model) +
        ':generateContent',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': o.key },
      body: body
    };
  }
  function geminiParse(j) {
    var cand = (j.candidates || [])[0];

    if (!cand || !cand.content) {
      var why = (j.promptFeedback && j.promptFeedback.blockReason) || (cand && cand.finishReason) || tr('no reply');
      throw new Error(tr('Gemini returned no answer ({why}).', { why: why }));
    }

    var text = [],
      calls = [];
    (cand.content.parts || []).forEach(function (p, i) {
      if (p.functionCall) calls.push({ id: 'call_' + i, name: p.functionCall.name, args: p.functionCall.args || {}, raw: p });
      else if (p.text && !p.thought) text.push(p.text);
    });
    var u = j.usageMetadata || {};
    return {
      text: text.join('\n'),
      calls: calls,
      usage: { input: u.promptTokenCount || 0, output: u.candidatesTokenCount || 0 }
    };
  }

  // ---- Public
  // o: { model, system, transcript, tools: [{ name, description, schema }], key, baseUrl, maxTokens }
  function buildRequest(id, o) {
    if (!provider(id)) throw new Error(tr('Unsupported AI provider: {id}.', { id: id }));

    var images = o.transcript.some(function (message) { return (message.images || []).length; });
    if (images && (o.supportsImages === false ||
        /^(gpt-3\.5|text-|code-|davinci|babbage|ada|.*embedding|.*embed-|.*whisper|.*tts)/i.test(o.model)))
      throw new Error(tr('This model does not support images. Choose an image-capable model.'));

    if (id === 'anthropic') return anthropicRequest(o);

    if (id === 'gemini') return geminiRequest(o);

    return openaiRequest(o, id);
  }
  // The provider's JSON reply -> { text, calls, usage: { input, output } }
  function parseResponse(id, json) {
    if (id === 'anthropic') return anthropicParse(json);

    if (id === 'gemini') return geminiParse(json);

    return openaiParse(json);
  }
  // A readable message from an error reply.
  function errorMessage(id, json, status) {
    var e = json && json.error;
    var msg = (e && (e.message || (typeof e === 'string' && e))) || (json && json.message) || '';

    if (status === 401 || status === 403) return tr('The provider rejected the key ({status}). {msg}', { status: status, msg: msg });

    if (status === 429) return tr('The provider says you are over a limit (429). {msg}', { msg: msg });

    return tr('The provider returned an error ({status}). {msg}', { status: status, msg: msg });
  }
  // How to list the models a key can use.
  function modelsRequest(id, o) {
    var base = (o.baseUrl || provider(id).base).replace(/\/+$/, '');

    if (id === 'anthropic')
      return {
        url: base + '/v1/models?limit=100',
        headers: { 'x-api-key': o.key, 'anthropic-version': '2023-06-01' }
      };

    if (id === 'gemini') return { url: base + '/models?pageSize=200', headers: { 'x-goog-api-key': o.key } };

    return { url: base + '/models', headers: o.key ? { authorization: 'Bearer ' + o.key } : {} };
  }
  function parseModels(id, json) {
    var list =
      id === 'gemini'
        ? (json.models || [])
            .filter(function (m) {
              return !m.supportedGenerationMethods || m.supportedGenerationMethods.indexOf('generateContent') >= 0;
            })
            .map(function (m) {
              return String(m.name || '').replace(/^models\//, '');
            })
        : (json.data || []).map(function (m) {
            return m.id;
          });
    return list.filter(Boolean).sort();
  }

  return {
    PROVIDERS: PROVIDERS,
    DEFAULTS: DEFAULTS,
    WRITE_MODES: WRITE_MODES,
    CONTEXT_MODES: CONTEXT_MODES,
    HISTORY_MODES: HISTORY_MODES,
    provider: provider,
    configured: configured,
    normalize: normalize,
    merge: merge,
    buildRequest: buildRequest,
    parseResponse: parseResponse,
    errorMessage: errorMessage,
    modelsRequest: modelsRequest,
    parseModels: parseModels
  };
});
