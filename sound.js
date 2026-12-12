(() => {
  let context, source;

  function stop() {
    if (!source) return;
    source.disconnect();
    source.stop();
    source = null;
  }

  function play(count = 2) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      stop();
      if (!context || context.state === 'closed') context = new Audio();
      if (context.state !== 'running') context.resume().catch(() => {});
      const rate = context.sampleRate;
      const clip = context.createBuffer(2, Math.ceil(rate * 0.74), rate);
      const channels = [clip.getChannelData(0), clip.getChannelData(1)];

      // Slightly stagger the two dice. Each bounce is shorter and quieter.
      [[0.04, 0.265, 0.425, 0.536, 0.613], [0.098, 0.318, 0.475, 0.59, 0.665]]
        .slice(0, count)
        .forEach((times, side) => times.forEach((time, i) => {
          const offset = Math.floor(rate * (time + 0.012 * Math.random()));
          const pitch = 2 * Math.PI * (900 + Math.random() * 290);
          const level = [0.55, 1, 0.73, 0.44, 0.22][i];
          for (let n = 0; n < rate * 0.06; n++) {
            const t = n / rate;
            const thud = 0.076 * Math.sin(1680 * t) * Math.exp(-105 * t);
            const tap = 0.087 * Math.sin(pitch * t) + 0.06 * Math.sin(2.62 * pitch * t);
            const click = 0.17 * (Math.random() - 0.5) * Math.exp(-530 * t);
            const sample = level * (thud + tap * Math.exp(-235 * t) + click);
            channels[side][offset + n] += sample;
            channels[1 - side][offset + n] += (count === 1 ? 1 : 0.69) * sample;
          }
        }));

      source = context.createBufferSource();
      source.buffer = clip;
      source.connect(context.destination);
      source.start();
    } catch {
      // Playback may be unavailable even when Web Audio is present.
      source = null;
    }
  }

  window.diceSound = { play, stop };
})();
