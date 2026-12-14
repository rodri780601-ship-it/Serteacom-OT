// Serteacom OT — generador de códigos QR sin librerías externas (funciona sin internet)
// Modo byte (UTF-8), corrección de errores nivel M, versiones 1 a 20 (hasta 666 bytes).
// Sigue la norma ISO/IEC 18004. Uso: OT_QR.svg('texto', { escala: 4 }) devuelve un <svg>.
window.OT_QR = (function () {
  'use strict';
  // Nivel M: codewords de corrección por bloque y número de bloques, versiones 1..20
  var ECC_POR_BLOQUE = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
  var BLOQUES = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
  var FORMATO_M = 0; // bits de nivel de corrección en el formato (L=1, M=0, Q=3, H=2)

  function bit(x, i) { return ((x >>> i) & 1) !== 0; }
  function modulosDatos(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) { var n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  }
  function capacidad(v) { return Math.floor(modulosDatos(v) / 8) - ECC_POR_BLOQUE[v - 1] * BLOQUES[v - 1]; }

  // Aritmética en GF(256) con el polinomio 0x11D y Reed-Solomon
  function mul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; }
  function divisor(grado) {
    var r = []; for (var i = 0; i < grado - 1; i++) r.push(0); r.push(1);
    var raiz = 1;
    for (i = 0; i < grado; i++) {
      for (var j = 0; j < r.length; j++) { r[j] = mul(r[j], raiz); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
      raiz = mul(raiz, 0x02);
    }
    return r;
  }
  function resto(datos, div) {
    var r = div.map(function () { return 0; });
    datos.forEach(function (b) {
      var f = b ^ r.shift(); r.push(0);
      div.forEach(function (c, i) { r[i] ^= mul(c, f); });
    });
    return r;
  }

  function utf8(s) { var b = unescape(encodeURIComponent(s)), r = []; for (var i = 0; i < b.length; i++) r.push(b.charCodeAt(i)); return r; }

  function crear(texto) {
    var datos = utf8(texto), v;
    for (v = 1; v <= 20; v++) { var cc = v < 10 ? 8 : 16; if (4 + cc + datos.length * 8 <= capacidad(v) * 8) break; }
    if (v > 20) throw new Error('Texto demasiado largo para el código QR');
    var cap = capacidad(v), tam = v * 4 + 17;

    // Flujo de bits: modo byte, largo, datos, terminador, relleno
    var bits = [];
    function poner(val, n) { for (var i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    poner(4, 4); poner(datos.length, v < 10 ? 8 : 16); datos.forEach(function (b) { poner(b, 8); });
    poner(0, Math.min(4, cap * 8 - bits.length));
    poner(0, (8 - bits.length % 8) % 8);
    for (var p = 0xEC; bits.length < cap * 8; p ^= 0xEC ^ 0x11) poner(p, 8);
    var cw = []; for (var i = 0; i < bits.length; i += 8) { var x = 0; for (var j = 0; j < 8; j++) x = (x << 1) | bits[i + j]; cw.push(x); }

    // Bloques con corrección de errores, intercalados
    var nb = BLOQUES[v - 1], ecl = ECC_POR_BLOQUE[v - 1], brutos = Math.floor(modulosDatos(v) / 8);
    var cortos = nb - brutos % nb, largoCorto = Math.floor(brutos / nb), div = divisor(ecl), bloques = [], k = 0;
    for (i = 0; i < nb; i++) {
      var dat = cw.slice(k, k + largoCorto - ecl + (i < cortos ? 0 : 1)); k += dat.length;
      var ecc = resto(dat, div);
      if (i < cortos) dat.push(0);
      bloques.push(dat.concat(ecc));
    }
    var final = [];
    for (i = 0; i < bloques[0].length; i++) for (j = 0; j < bloques.length; j++) if (i !== largoCorto - ecl || j >= cortos) final.push(bloques[j][i]);

    // Matriz y patrones de función
    var m = [], fn = [];
    for (i = 0; i < tam; i++) { m.push(new Array(tam).fill(false)); fn.push(new Array(tam).fill(false)); }
    function fijar(x, y, oscuro) { m[y][x] = oscuro; fn[y][x] = true; }
    for (i = 0; i < tam; i++) { fijar(6, i, i % 2 === 0); fijar(i, 6, i % 2 === 0); }
    [[3, 3], [tam - 4, 3], [3, tam - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = c[0] + dx, yy = c[1] + dy;
        if (xx >= 0 && xx < tam && yy >= 0 && yy < tam) fijar(xx, yy, d !== 2 && d !== 4);
      }
    });
    var al = [];
    if (v > 1) {
      var na = Math.floor(v / 7) + 2, paso = Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2;
      al = [6]; for (var pos = tam - 7; al.length < na; pos -= paso) al.splice(1, 0, pos);
    }
    al.forEach(function (a, ai) {
      al.forEach(function (b, bi) {
        if ((ai === 0 && bi === 0) || (ai === 0 && bi === al.length - 1) || (ai === al.length - 1 && bi === 0)) return;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) fijar(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      });
    });
    function formato(mask) {
      var d = FORMATO_M << 3 | mask, r = d;
      for (var i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var b = (d << 10 | r) ^ 0x5412;
      for (i = 0; i <= 5; i++) fijar(8, i, bit(b, i));
      fijar(8, 7, bit(b, 6)); fijar(8, 8, bit(b, 7)); fijar(7, 8, bit(b, 8));
      for (i = 9; i < 15; i++) fijar(14 - i, 8, bit(b, i));
      for (i = 0; i < 8; i++) fijar(tam - 1 - i, 8, bit(b, i));
      for (i = 8; i < 15; i++) fijar(8, tam - 15 + i, bit(b, i));
      fijar(8, tam - 8, true);
    }
    formato(0);
    if (v >= 7) {
      var r = v; for (i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      var vb = v << 12 | r;
      for (i = 0; i < 18; i++) { var a = tam - 11 + i % 3, b2 = Math.floor(i / 3); fijar(a, b2, bit(vb, i)); fijar(b2, a, bit(vb, i)); }
    }

    // Datos en zigzag
    var n = 0;
    for (var der = tam - 1; der >= 1; der -= 2) {
      if (der === 6) der = 5;
      for (var vert = 0; vert < tam; vert++) for (j = 0; j < 2; j++) {
        var cx = der - j, arriba = ((der + 1) & 2) === 0, cy = arriba ? tam - 1 - vert : vert;
        if (!fn[cy][cx] && n < final.length * 8) { m[cy][cx] = bit(final[n >>> 3], 7 - (n & 7)); n++; }
      }
    }

    // Máscara con menor penalización
    function mascara(k) {
      for (var y = 0; y < tam; y++) for (var x = 0; x < tam; x++) {
        var inv = [(x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0, (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, x * y % 2 + x * y % 3 === 0, (x * y % 2 + x * y % 3) % 2 === 0, ((x + y) % 2 + x * y % 3) % 2 === 0][k];
        if (inv && !fn[y][x]) m[y][x] = !m[y][x];
      }
    }
    function penalizacion() {
      var pen = 0, oscuros = 0, y, x;
      function linea(get) {
        var run = 1, s = 0;
        for (var i = 1; i <= tam; i++) {
          if (i < tam && get(i) === get(i - 1)) run++;
          else { if (run >= 5) s += 3 + run - 5; run = 1; }
        }
        for (i = 0; i + 11 <= tam; i++) {
          var pat = ''; for (var q = 0; q < 11; q++) pat += get(i + q) ? '1' : '0';
          if (pat === '10111010000' || pat === '00001011101') s += 40;
        }
        return s;
      }
      for (y = 0; y < tam; y++) pen += linea(function (i) { return m[y][i]; });
      for (x = 0; x < tam; x++) pen += linea(function (i) { return m[i][x]; });
      for (y = 0; y < tam - 1; y++) for (x = 0; x < tam - 1; x++) { var c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) pen += 3; }
      for (y = 0; y < tam; y++) for (x = 0; x < tam; x++) if (m[y][x]) oscuros++;
      var total = tam * tam;
      return pen + (Math.ceil(Math.abs(oscuros * 20 - total * 10) / total) - 1) * 10;
    }
    var mejor = 0, minPen = Infinity;
    for (k = 0; k < 8; k++) { mascara(k); formato(k); var pe = penalizacion(); if (pe < minPen) { minPen = pe; mejor = k; } mascara(k); }
    mascara(mejor); formato(mejor);
    return { version: v, tam: tam, modulos: m };
  }

  // SVG con margen de 4 módulos (zona silenciosa)
  function svg(texto, opt) {
    opt = opt || {};
    var q = crear(texto), e = opt.escala || 4, borde = 4, lado = (q.tam + borde * 2) * e, d = '';
    q.modulos.forEach(function (fila, y) { fila.forEach(function (os, x) { if (os) d += 'M' + (x + borde) + ',' + (y + borde) + 'h1v1h-1z'; }); });
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + lado + '" height="' + lado + '" viewBox="0 0 ' + (q.tam + borde * 2) + ' ' + (q.tam + borde * 2) + '" shape-rendering="crispEdges" role="img" aria-label="' + (opt.etiqueta || 'Código QR') + '"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }
  return { crear: crear, svg: svg };
})();
