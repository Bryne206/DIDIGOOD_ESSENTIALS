/* The suds and squeegee behind the hero and the app's opening */

function drawBubble(ctx, x, y, r) {
    const g = ctx.createRadialGradient(x - r * .3, y - r * .35, r * .1, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(.7, '#f1fbf6');
    g.addColorStop(1, '#cdeadd');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
}

/** A sheet of suds. With a crest, the canvas is that much taller and its top edge is loose bubbles. */
export function makeSuds(w, h, crest = 0) {
    const suds = document.createElement('canvas');
    suds.width = w;
    suds.height = h + crest;
    const ctx = suds.getContext('2d');
    ctx.fillStyle = '#e6f6ee';
    ctx.fillRect(0, crest, w, h);
    const count = Math.min(1500, Math.round(w * h / 620));
    for (let i = 0; i < count; i++) {
        const r = 5 + Math.random() ** 3 * 38;
        drawBubble(ctx, Math.random() * w, crest + Math.random() * h, Math.min(r, crest || r));
    }
    if (crest) {
        for (let x = 0; x < w + 20; x += 9) {
            const r = 8 + Math.random() ** 2 * crest * .4;
            drawBubble(ctx, x, crest + (Math.random() - .3) * 24, r);
        }
    }
    return suds;
}

/** Wipes a canvas clean, snaking down it in passes like cleaning a window. Resolves when it is clear. */
export function squeegee(canvas, { delay = 0 } = {}) {
    const { width: w, height: h } = canvas;
    const ctx = canvas.getContext('2d');
    const passes = w > 860 ? 3 : 4;
    const band = h / passes;
    const blade = band * 1.12;
    const duration = passes * 480;
    const ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
    const margin = 60;
    let start, lastPass = 0, lastX = -margin;

    const clearTo = (pass, from, to) => {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillRect(Math.min(from, to), pass * band - blade * .06, Math.abs(to - from) + 1, blade);
    };
    const edge = (pass, goingRight) => goingRight ? w + margin : -margin;

    const tool = document.createElement('div');
    tool.style.cssText = `position:absolute;left:-7px;top:0;z-index:2;width:14px;height:${blade}px;border-radius:7px;background:#14532d;pointer-events:none;transform:translate(-80px,0)`;
    canvas.after(tool);

    return new Promise(done => {
        function frame(now) {
            start ??= now + delay;
            const t = Math.max(0, now - start) / duration * passes;
            const pass = Math.min(passes - 1, Math.floor(t));
            const right = pass % 2 === 0;
            while (lastPass < pass) {
                clearTo(lastPass, lastX, edge(lastPass, lastPass % 2 === 0));
                lastPass++;
                lastX = edge(lastPass, lastPass % 2 !== 0);
            }
            const p = ease(Math.min(1, t - pass));
            const x = right ? -margin + p * (w + 2 * margin) : w + margin - p * (w + 2 * margin);
            clearTo(pass, lastX, x);
            lastX = x;
            tool.style.transform = `translate(${x}px, ${pass * band - blade * .06}px)`;
            if (t < passes) return requestAnimationFrame(frame);
            tool.remove();
            done();
        }
        requestAnimationFrame(frame);
    });
}
