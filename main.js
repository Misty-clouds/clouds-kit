(function () {
  "use strict";

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };

  /* ---------- Hero: shrinks, rounds and dims as the next section slides over it ---------- */
  var hero = document.querySelector("[data-hero]");
  var heroCopy = document.querySelector("[data-hero-copy]");
  var heroDim = document.querySelector("[data-hero-dim]");

  /* ---------- Problem paragraph: words light up as it scrolls through ---------- */
  var words = document.querySelector("[data-scroll-words]");
  var wordEls = [];
  if (words) {
    var wrapWords = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) frag.appendChild(document.createTextNode(part));
            else {
              var s = document.createElement("span");
              s.className = "w";
              s.textContent = part;
              frag.appendChild(s);
              wordEls.push(s);
            }
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1) wrapWords(child);
      });
    };
    wrapWords(words);
  }

  /* ---------- Process line ---------- */
  var process = document.querySelector("[data-process]");
  var processFill = document.querySelector("[data-process-fill]");
  var steps = process ? process.querySelectorAll("li") : [];

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  }

  function update() {
    ticking = false;
    var vh = window.innerHeight;

    if (hero && !reduced) {
      var p = clamp(window.scrollY / vh, 0, 1); // 0..1 over the first screen
      var t = clamp(p / 0.5, 0, 1) * 1; // matches the [0, 0.5] ranges on cloudstech.org
      hero.style.transform = "scale(" + lerp(1, 0.92, clamp(p, 0, 1)) + ")";
      hero.style.borderRadius = lerp(0, 40, clamp(p, 0, 1)) + "px";
      heroCopy.style.transform = "translateY(" + lerp(0, -120, t) + "px)";
      heroDim.style.opacity = lerp(0, 0.6, clamp(p, 0, 1));
    }

    if (wordEls.length) {
      var r = words.getBoundingClientRect();
      // From the paragraph's top at 80% of the screen to its bottom at 45%.
      var start = vh * 0.8, end = vh * 0.45;
      var prog = clamp((start - r.top) / (r.height + start - end), 0, 1);
      var lit = reduced ? wordEls.length : Math.round(prog * wordEls.length);
      for (var i = 0; i < wordEls.length; i++) wordEls[i].classList.toggle("on", i < lit);
    }

    if (process) {
      var pr = process.getBoundingClientRect();
      var pp = clamp((vh * 0.75 - pr.top) / (pr.height + vh * 0.2), 0, 1);
      if (reduced) pp = 1;
      processFill.style.transform = "scaleX(" + pp + ")";
      steps.forEach(function (li, idx) {
        li.classList.toggle("lit", pp >= idx / steps.length - 0.02);
      });
    }
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  update();

  /* ---------- Reveal on view, plus counters ---------- */
  function countUp(el) {
    var target = +el.dataset.count;
    if (reduced) {
      el.textContent = target.toLocaleString();
      return;
    }
    var t0 = performance.now();
    var dur = 1400;
    (function tick(now) {
      var k = clamp((now - t0) / dur, 0, 1);
      var e = 1 - Math.pow(1 - k, 4);
      el.textContent = Math.round(target * e).toLocaleString();
      if (k < 1) requestAnimationFrame(tick);
    })(t0);
  }

  var io = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        el.classList.add("in");
        el.querySelectorAll("[data-count]").forEach(countUp);
        io.unobserve(el);
      });
    },
    { rootMargin: "0px 0px -12% 0px" }
  );
  document.querySelectorAll(".reveal").forEach(function (el, i) {
    el.style.transitionDelay = (i % 4) * 0.08 + "s";
    io.observe(el);
  });

  /* ---------- Terminal: types a real session when it scrolls into view ---------- */
  var SCRIPT = [
    { cmd: "clouds-kit kit add records --target api --set name=projects --set fields=\"name:string,budget:number,launch:date?\" --dry-run" },
    { out: "Add records-nestjs 0.1.0\n\n" },
    { out: "<span class=t-dim>Options:</span>\n  name = projects\n  fields = name:string,budget:number,launch:date?\n  store = file\n\n" },
    {
      out:
        "<span class=t-dim>Files:</span>\n" +
        "  create         src/projects/records.model.ts\n" +
        "  create         src/projects/records.fields.ts\n" +
        "  create         src/projects/records.controller.ts\n" +
        "  create         src/projects/records.module.ts\n" +
        "  create         src/projects/records.scope.ts  <span class=t-own>(project-owned)</span>\n" +
        "  create         src/projects/records.providers.ts  <span class=t-own>(project-owned)</span>\n" +
        "  create         test/projects.e2e.test.ts\n\n",
    },
    { out: "<span class=t-dim>Patches:</span>\n  apply          src/app.module.ts: register RecordsModule\n\n" },
    { cmd: "clouds-kit kit add records --target api --set name=projects --set fields=\"name:string,budget:number,launch:date?\"" },
  ];

  var term = document.querySelector("[data-typed]");
  if (term) {
    var html = "";
    var render = function (extra) {
      term.innerHTML = html + (extra || "") + '<span class="caret"></span>';
      var body = term.parentElement;
      body.scrollTop = body.scrollHeight;
    };
    var prompt = '<span class="t-prompt">$</span> ';
    var escape = function (s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;"); };

    var play = function () {
      if (reduced) {
        SCRIPT.forEach(function (s) { html += s.cmd ? prompt + escape(s.cmd) + "\n" : s.out; });
        render();
        return;
      }
      var i = 0;
      var next = function () {
        if (i >= SCRIPT.length) {
          render();
          return;
        }
        var step = SCRIPT[i++];
        if (step.cmd) {
          var c = 0;
          var typeChar = function () {
            c += 2;
            render(prompt + escape(step.cmd.slice(0, c)));
            if (c < step.cmd.length) setTimeout(typeChar, 18 + Math.random() * 24);
            else {
              html += prompt + escape(step.cmd) + "\n";
              setTimeout(next, 420);
            }
          };
          render(prompt);
          setTimeout(typeChar, 500);
        } else {
          html += step.out;
          render();
          setTimeout(next, 260);
        }
      };
      next();
    };

    var tio = new IntersectionObserver(
      function (entries) {
        if (entries[0].isIntersecting) {
          tio.disconnect();
          play();
        }
      },
      { threshold: 0.35 }
    );
    tio.observe(term);
    render();
  }

  /* ---------- Copy buttons ---------- */
  var toast = document.querySelector("[data-toast]");
  var toastTimer;
  function notify(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 1600);
  }
  function copy(text) {
    var done = function () { notify("Copied to clipboard"); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { notify("Copy failed — select the text instead"); });
    } else {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        done();
      } catch (_) {
        notify("Copy failed — select the text instead");
      }
      ta.remove();
    }
  }
  document.querySelectorAll("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () { copy(b.dataset.copy); });
  });
  document.querySelectorAll("[data-copy-block]").forEach(function (b) {
    b.addEventListener("click", function () {
      var src = document.getElementById(b.dataset.copyBlock);
      copy(src.textContent.trim());
    });
  });
})();
