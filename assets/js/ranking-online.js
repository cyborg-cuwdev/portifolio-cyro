'use strict';

const rankingOnline = (() => {
  const { url, publishableKey } = rankingConfig;
  const endpoint = url.replace(/\/$/, '') + '/functions/v1/tiresias-jogo';
  const available = /^https:\/\/[^/]+$/.test(url.replace(/\/$/, '')) &&
    publishableKey.startsWith('sb_publishable_') && location.protocol !== 'file:';
  let token;
  let clockOffset = 0;
  let startsAt = 0;

  async function request(op, payload = {}) {
    if (!available) throw new Error('configuracao');
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: publishableKey },
      body: JSON.stringify({ op, ...payload }),
      signal: AbortSignal.timeout(4500)
    });
    const data = await response.json();
    if (!response.ok) {
      throw Object.assign(new Error(data.erro ?? 'servico'), { data, status: response.status });
    }
    return data;
  }

  async function start() {
    const preparing = performance.now();
    const prepared = await request('preparar');
    const prepareRtt = performance.now() - preparing;
    if (!/^[a-f0-9]{64}$/.test(prepared.token ?? '') ||
        !prepared.fila || ![1, 2, 3, 4, 5, 6].every(n => prepared.fila[n])) {
      throw new Error('reserva_invalida');
    }

    const antecedencia = Math.min(5500, Math.max(900, Math.ceil(prepareRtt * 2 + 400)));
    const sent = performance.now();
    const scheduled = await request('largar', { token: prepared.token, antecedencia });
    const received = performance.now();
    if (!Number.isFinite(scheduled.agora) || !Number.isFinite(scheduled.inicio) ||
        scheduled.inicio - scheduled.agora <= received - sent) {
      throw new Error('largada_atrasada');
    }
    clockOffset = scheduled.agora - (sent + received) / 2;
    startsAt = scheduled.inicio;
    token = prepared.token;
    return prepared.fila;
  }

  async function decide(numero, aprovar) {
    try {
      return await request('decidir', { token, numero, aprovar });
    } catch (error) {
      if (error.status && error.status < 500) throw error;
      return request('decidir', { token, numero, aprovar });
    }
  }

  return {
    available,
    start,
    now: () => performance.now() + clockOffset,
    firstOpening: () => startsAt + Math.floor(342 * 2000 / 356),
    replenish: () => request('reserva', { token }),
    decide,
    publish: apelido => request('publicar', { token, apelido }),
    load: () => request('consultar')
  };
})();
