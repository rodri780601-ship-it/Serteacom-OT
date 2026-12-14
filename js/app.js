// Serteacom OT — sistema de trazabilidad de órdenes de trabajo (maqueta funcional)
// Los datos se guardan en el navegador (localStorage). No hay servidor.
(function () {
  'use strict';
  var C = window.OT_CONF;
  // Los datos llevan su versión de esquema en DB.v; al abrir datos de una versión anterior se migran (ver MIG)
  var KEY = 'serteacom-ot', OLDKEY = 'serteacom-ot-v1', UKEY = 'serteacom-ot-user';
  var DB = null, ME = null;
  var UI = { tab: {}, notif: false, f: { estado: '', cliente: '', tecnico: '', q: '' }, bq: '', pg: {} };
  var DAY = 864e5;
  var IVA = 0.19;

  // ------------------------------------------------------------ utilidades
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nowISO() { return new Date().toISOString(); }
  function fmtD(i) { return i ? new Date(i).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; }
  function fmtDT(i) { return i ? new Date(i).toLocaleString('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'; }
  function rel(i) {
    var m = (Date.now() - new Date(i).getTime()) / 6e4;
    if (m < 1) return 'recién'; if (m < 60) return 'hace ' + Math.round(m) + ' min';
    var h = m / 60; if (h < 24) return 'hace ' + Math.round(h) + ' h';
    var d = h / 24; return 'hace ' + Math.round(d) + (Math.round(d) === 1 ? ' día' : ' días');
  }
  function money(v) { return '$' + Math.round(v || 0).toLocaleString('es-CL'); }
  function num(v) { var n = parseFloat(String(v || '').replace(/\./g, '').replace(',', '.')); return isNaN(n) ? 0 : n; }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function user(id) { return byId(DB.users, id) || { nombre: '—', rol: '' }; }
  function cli(id) { return byId(DB.clientes, id) || { nombre: '—' }; }
  function eq(id) { return byId(DB.equipos, id) || { tipo: '—', marca: '', modelo: '', serie: '', tag: '' }; }
  function getOT(id) { return byId(DB.ots, id); }
  function svc(k) { var s = C.SERVICIOS.filter(function (x) { return x.k === k; })[0]; return s ? s.t : k; }
  function initials(n) { return n.split(' ').map(function (p) { return p[0]; }).slice(0, 2).join(''); }
  // Presupuesto: cada ítem vale cantidad × unitario (+ recargo %); en UF se convierte a pesos con el valor de la UF guardado en el presupuesto
  function itemTotal(i) { var t = (i.cant || 0) * (i.unit != null ? i.unit : i.precio || 0) * (1 + (i.recargo ? (i.recargoPct || 0) / 100 : 0)); return Math.round(t * 100) / 100; }
  function netoMon(c) { return Math.round(c.items.reduce(function (a, i) { return a + itemTotal(i); }, 0) * 100) / 100; }
  function neto(c) { var n = netoMon(c); return Math.round(c.moneda === 'UF' ? n * (c.valorUF || 0) : n); } // siempre en pesos
  function fmtUF(v) { return 'UF ' + Number(v || 0).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtMon(v, moneda) { return moneda === 'UF' ? fmtUF(v) : money(v); }
  function formaPago(k) { var x = C.FORMAS_PAGO.filter(function (p) { return p.k === k; })[0]; return x || { k: '', t: '—', dias: 30 }; }
  // Potencia del equipo en kW (acepta «45 kW», «7,5 kW», «75 HP»); null si no se puede leer
  var HP_KW = 0.7457;
  function potKW(s) { var m = String(s || '').replace(/\./g, '').replace(',', '.').match(/([\d.]+)\s*(kw|hp|cv)?/i); if (!m) return null; var v = parseFloat(m[1]); if (isNaN(v)) return null; return /hp|cv/i.test(m[2] || '') ? Math.round(v * HP_KW * 10) / 10 : v; }
  function fmtPot(kw) { return kw == null ? '—' : fmtDec(kw) + ' kW (' + fmtDec(Math.round(kw / HP_KW * 10) / 10) + ' HP)'; }
  function fmtDec(v) { return Number(v).toLocaleString('es-CL', { maximumFractionDigits: 2 }); }
  // Números con decimales en formato chileno (1.234,56); devuelve NaN si el formato no es válido
  function dec(s) { s = String(s == null ? '' : s).trim(); if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d+)?$/.test(s)) return NaN; return parseFloat(s.replace(/\./g, '').replace(',', '.')); }
  function decErr(s, nombre, maxDec) { var v = dec(s); if (isNaN(v)) return 'Indique ' + nombre + ' como número (ej.: 1.234,56).'; var d = String(s).split(',')[1]; if (d && d.length > maxDec) return 'Indique ' + nombre + ' con máximo ' + maxDec + ' decimales.'; return ''; }
  // Rango razonable del valor de la UF (pesos)
  var UF_MIN = 30000, UF_MAX = 60000;
  function ufErr(s) { var e = decErr(s, 'el valor de la UF', 2); if (e) return e; var v = dec(s); if (v < UF_MIN || v > UF_MAX) return 'Indique un valor de la UF entre $' + fmtN(UF_MIN) + ' y $' + fmtN(UF_MAX) + ' (ingresó $' + fmtDec(v) + ').'; return ''; }
  // Fecha de la última reparación del equipo (OT entregada o cerrada, distinta de la actual)
  function ultimaReparacion(eid, exceptoId) {
    var fs = DB.ots.filter(function (x) { return x.equipoId === eid && x.id !== exceptoId && (x.fechas.entregada || x.fechas.cerrada) && !x.resultado; })
      .map(function (x) { return { ot: x.id, fecha: x.fechas.entregada || x.fechas.cerrada }; }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
    return fs[0] || null;
  }
  // Resultado de cierre sin reparación (las reparadas no tienen resultado)
  var RESULTADOS = { baja: 'De baja (sin reparación posible)', devuelto: 'Devuelto sin reparar' };
  function resBadge(o) { return o.resultado ? ' <span class="badge res-' + o.resultado + '">' + (o.resultado === 'baja' ? 'De baja' : 'Devuelto sin reparar') + '</span>' : ''; }
  // Garantía: vigente si la fecha «garantía hasta» de la orden original no ha pasado
  function garantiaVigente(x) { return !!(x && x.garantiaHasta && isoDia(x.garantiaHasta) >= hoy()); }
  function garantiaTxt(x) { return garantiaVigente(x) ? 'Garantía vigente hasta el ' + fmtD(x.garantiaHasta) : 'Garantía vencida el ' + fmtD(x.garantiaHasta); }
  // Órdenes originales posibles para un reingreso por garantía: cerradas y reparadas (con fecha de garantía)
  function otsConGarantia() { return visibleOTs().filter(function (x) { return x.estado === 'cerrada' && !x.resultado && x.garantiaHasta; }).sort(function (a, b) { return a.fechas.cerrada < b.fechas.cerrada ? 1 : -1; }); }
  function garantiaFields() {
    return '<fieldset><legend>Garantía</legend><div class="fgrid"><label class="check full"><input type="checkbox" name="garantia" data-garantia> Ingreso por garantía de una reparación anterior</label>' +
      '<label class="f full" data-garbox hidden><span>Orden original del mismo equipo <span class="req">*</span></span><select name="garantiaDe" data-garsel><option value="">Seleccione…</option>' + otsConGarantia().map(function (x) {
        return '<option value="' + x.id + '" data-eq="' + x.equipoId + '" hidden>' + x.id + ' · ' + esc(svc(x.servicio)) + ' · cerrada el ' + fmtD(x.fechas.cerrada) + ' · ' + (garantiaVigente(x) ? 'vigente hasta ' : 'vencida el ') + fmtD(x.garantiaHasta) + '</option>';
      }).join('') + '</select><span class="hint">Se muestran las órdenes cerradas del equipo elegido. Si la garantía está vigente, el presupuesto se propone en $0.</span></label></div></fieldset>';
  }
  function validaGarantia(f, cid, eid) {
    var x = getOT(f.garantiaDe);
    if (!eid || eid === 'nuevo') return err('Elija un equipo ya registrado: un ingreso por garantía se enlaza a una orden anterior del mismo equipo.');
    if (!x) return err('Seleccione la orden original del ingreso por garantía.');
    if (x.equipoId !== eid || x.clienteId !== cid || !canSee(x)) return err('Seleccione una orden original del mismo equipo.');
    if (x.estado !== 'cerrada' || x.resultado || !x.garantiaHasta) return err('Seleccione una orden original cerrada y reparada (con garantía).');
    return { x: x, vigente: garantiaVigente(x) };
  }
  function enlazarGarantia(ot, g) {
    ot.garantiaDe = g.x.id; ot.garantiaVigente = g.vigente;
    g.x.reingresos = g.x.reingresos || []; g.x.reingresos.push(ot.id);
    log(ot, 'Ingreso por garantía', 'Orden original ' + g.x.id + ' · ' + garantiaTxt(g.x));
    log(g.x, 'Reingreso por garantía', 'Nueva orden ' + ot.id + ' · ' + garantiaTxt(g.x));
  }
  function rolName(r) { return { jefe: 'Jefe de operaciones', tecnico: 'Técnico', cliente: 'Cliente' }[r] || ''; }
  function active(o) { return ['cerrada', 'rechazada', 'cancelada'].indexOf(o.estado) < 0; }
  function stIdx(o) { return C.FLOW.indexOf(o.estado); }
  // El cliente ve un flujo simplificado: no ve el avance interno ni el control de calidad
  var CLI_FLOW = [
    { k: 'solicitud', l: 'Solicitud recibida', short: 'Solicitud', st: ['solicitada', 'asignada'] },
    { k: 'diagcot', l: 'Diagnóstico y presupuesto', short: 'Diagnóstico y presupuesto', st: ['diagnostico', 'cotizacion'] },
    { k: 'aprobacion', l: 'Esperando su aprobación', short: 'Aprobación', st: ['aprobacion'] },
    { k: 'ejecucion', l: 'En ejecución', short: 'Ejecución', st: ['ejecucion', 'revision'] },
    { k: 'coordinacion', l: 'Coordinación de entrega', short: 'Coordinación', st: ['despacho', 'coordinado'] },
    { k: 'entrega', l: 'Entregada', short: 'Entrega', st: ['entregada'] },
    { k: 'cierre', l: 'Cerrada', short: 'Cierre', st: ['cerrada'] }
  ];
  function isCli() { return ME && ME.rol === 'cliente'; }
  function cliStage(st) { for (var i = 0; i < CLI_FLOW.length; i++) if (CLI_FLOW[i].st.indexOf(st) >= 0) return i; return -1; }
  function badge(st) {
    var c = isCli() ? cliStage(st) : -1;
    if (c >= 0) return '<span class="badge st-' + CLI_FLOW[c].st[0] + '">' + esc(CLI_FLOW[c].l) + '</span>';
    return '<span class="badge st-' + st + '">' + esc(C.ST[st].l) + '</span>';
  }
  // Criticidad: siempre con etiqueta de texto (no solo color)
  function critTxt(p) { var c = C.CRIT.filter(function (x) { return x.k === p; })[0]; return c ? c.t : 'Normal'; }
  function prio(p) { return '<span class="prio prio-' + esc(p) + '">' + critTxt(p) + '</span>'; }
  function critOpts(sel) { return C.CRIT.map(function (c) { return '<option value="' + c.k + '"' + (c.k === (sel || 'normal') ? ' selected' : '') + '>' + c.t + '</option>'; }).join(''); }
  function serieTxt(e) { return e.sinSerie ? 'Sin serie legible' : (e.serie || '—'); }
  function tagTxt(e) { return [e.tag, e.tagInterno].filter(Boolean).join(' · ') || '—'; }
  function eqName(e) { return esc(e.tipo + ' ' + e.marca + ' ' + e.modelo); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function hoy() { return ymd(new Date()); }
  function isoDia(i) { return i ? ymd(new Date(i)) : ''; }
  function diaISO(s) { return new Date(s + 'T12:00').toISOString(); }
  function emisora(id) { return byId(DB.emisoras, id) || { razon: '—', rut: '', giro: '', direccion: '', comuna: '' }; }
  function planta(cid, pid) { return (cli(cid).plantas || []).filter(function (p) { return p.id === pid; })[0] || null; }
  function superv(cid, pid, sid) { var p = planta(cid, pid); return (p && (p.supervisores || []).filter(function (s) { return s.id === sid; })[0]) || null; }
  function docNum(o, k) { return (o.docs && o.docs[k] && o.docs[k].numero) || ''; }
  // Documentos que el cliente exige para facturar y que siguen pendientes en esta OT
  function docsFaltan(o) { return (cli(o.clienteId).docsExigidos || []).filter(function (k) { return !o.docs || !o.docs[k] || o.docs[k].estado === 'pendiente'; }); }
  function docsIni(c) { var d = {}; C.DOCS.forEach(function (x) { d[x.k] = { estado: (c.docsExigidos || []).indexOf(x.k) >= 0 ? 'pendiente' : 'noaplica', numero: '', fecha: null, archivo: null }; }); return d; }
  function emisoraTxt(id) { var m = emisora(id); return esc(m.razon) + ' · RUT ' + esc(m.rut) + '<br>' + esc(m.giro) + ' · ' + esc([m.direccion, m.comuna].filter(Boolean).join(', ')); }
  function docBadge(st) { return '<span class="badge doc-' + st + '">' + C.DOC_EST[st] + '</span>'; }

  // ------------------------------------------------------------ validaciones (funciones únicas, reutilizadas en todos los formularios)
  // Las acciones devuelven err('…') para rechazar el formulario sin guardar nada
  function err(m) { return { error: m }; }
  function rutLimpio(r) { return String(r || '').replace(/[.\s-]/g, '').toUpperCase(); }
  function rutDV(cuerpo) {
    var s = 0, m = 2;
    for (var i = cuerpo.length - 1; i >= 0; i--) { s += +cuerpo[i] * m; m = m === 7 ? 2 : m + 1; }
    var r = 11 - s % 11;
    return r === 11 ? '0' : r === 10 ? 'K' : String(r);
  }
  // RUT chileno: acepta 12.345.678-5, 12345678-5 o 123456785; el dígito verificador se comprueba con módulo 11
  function rutValido(r) {
    var s = String(r || '').trim().toUpperCase();
    if (!/^(\d{1,2}(\.\d{3}){2}|\d{7,8})-?[0-9K]$/.test(s)) return false;
    var c = rutLimpio(s);
    return rutDV(c.slice(0, -1)) === c.slice(-1);
  }
  function rutFmt(r) { var c = rutLimpio(r); return c.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + c.slice(-1); }
  function rutErr(r, quien) {
    if (!r) return 'Indique el RUT ' + quien + '.';
    if (!rutValido(r)) return 'Indique un RUT válido ' + quien + ' (ej.: 76.123.456-0): el formato o el dígito verificador no corresponde.';
    return '';
  }
  // Fechas: solo con selector; años entre 2015 y el año siguiente; opcionalmente sin fechas futuras
  var AMIN = 2015;
  function amax() { return new Date().getFullYear() + 1; }
  function fechaErr(s, nombre, noFutura) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return 'Indique ' + nombre + ' con el selector de fecha.';
    var p = s.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]);
    if (d.getFullYear() !== p[0] || d.getMonth() !== p[1] - 1 || d.getDate() !== p[2]) return 'Indique ' + nombre + ': esa fecha no existe.';
    if (p[0] < AMIN || p[0] > amax()) return 'Indique ' + nombre + ' entre los años ' + AMIN + ' y ' + amax() + '.';
    if (noFutura && s > hoy()) return 'Indique ' + nombre + ': no puede ser una fecha futura.';
    return '';
  }
  function fDate(name, val, opt) {
    opt = opt || {};
    return '<input type="date" name="' + name + '" min="' + AMIN + '-01-01" max="' + (opt.noFutura ? hoy() : amax() + '-12-31') + '"' + (val ? ' value="' + val + '"' : '') + (opt.req ? ' required' : '') + (opt.attr || '') + '>';
  }
  // Montos: enteros no negativos en pesos (se aceptan puntos de miles); sin límite de 32 bits
  function monto(s) { return Number(String(s == null ? '' : s).trim().replace(/\./g, '')); }
  function montoErr(s, nombre, opcional) {
    s = String(s == null ? '' : s).trim();
    if (!s) return opcional ? '' : 'Indique ' + nombre + '.';
    if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(s)) return 'Indique ' + nombre + ' como monto entero en pesos, sin decimales ni signo (ej.: 1.250.000).';
    if (!Number.isSafeInteger(monto(s))) return 'Indique ' + nombre + ': el monto es demasiado grande.';
    return '';
  }
  function fmtN(v) { return Number(v || 0).toLocaleString('es-CL'); }
  function fMonto(name, val, attr) { return '<input name="' + name + '" inputmode="numeric" autocomplete="off" data-monto' + (val !== '' && val != null ? ' value="' + fmtN(val) + '"' : '') + (attr || '') + '>'; }
  function normTxt(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }

  // ------------------------------------------------------------ valor de la UF
  // Hoy el valor de la UF lo ingresa el jefe (la maqueta funciona sin internet) y queda guardado en cada presupuesto.
  // Para conectarla a una fuente oficial (Banco Central o CMF) basta reemplazar el cuerpo de esta función por la
  // consulta y devolver el mismo objeto { valor, fecha, fuente }; el resto del sistema no cambia.
  function obtenerValorUF() {
    if (!DB.valorUF) return null;
    return { valor: DB.valorUF.valor, fecha: DB.valorUF.fecha, fuente: 'Ingresado por ' + user(DB.valorUF.user).nombre };
  }

  // ------------------------------------------------------------ facturación y cobranza
  // Una factura agrupa 1 o más OT del mismo cliente y empresa emisora; su número es único por emisora
  var TRAMOS = [['porvencer', 'Por vencer'], ['1-30', '1 a 30 días'], ['31-60', '31 a 60 días'], ['61-90', '61 a 90 días'], ['90+', 'Más de 90 días']];
  function pagado(fa) { return fa.pagos.reduce(function (a, p) { return a + p.monto; }, 0); }
  function saldo(fa) { return fa.estado === 'anulada' ? 0 : Math.max(0, fa.total - pagado(fa)); }
  function estadoFac(fa) { if (fa.anulacion) return 'anulada'; if (fa.factoring) return 'factoring'; var p = pagado(fa); return p >= fa.total ? 'pagada' : p > 0 ? 'parcial' : 'emitida'; }
  // El cliente no ve la cesión a factoring (dato interno)
  function estadoCli(fa) { if (fa.estado !== 'factoring') return fa.estado; var p = pagado(fa); return p >= fa.total ? 'pagada' : p > 0 ? 'parcial' : 'emitida'; }
  function facDe(o) { var fa = o && o.facturaId && byId(DB.facturas, o.facturaId); return fa && fa.estado !== 'anulada' ? fa : null; }
  // Días desde el vencimiento (negativo = faltan días para vencer)
  function diasVencida(fa) { return Math.round((new Date(hoy() + 'T12:00') - new Date(isoDia(fa.vence) + 'T12:00')) / DAY); }
  function tramo(fa) { var d = diasVencida(fa); return d <= 0 ? 'porvencer' : d <= 30 ? '1-30' : d <= 60 ? '31-60' : d <= 90 ? '61-90' : '90+'; }
  function tramoTxt(k) { return (TRAMOS.filter(function (t) { return t[0] === k; })[0] || ['', ''])[1]; }
  // Cuentas por cobrar: saldo > 0, sin anuladas ni cedidas a factoring
  function porCobrar() { return DB.facturas.filter(function (fa) { return fa.estado !== 'anulada' && fa.estado !== 'factoring' && saldo(fa) > 0; }); }
  // OT que se pueden facturar: entregadas o cerradas, con presupuesto aprobado y sin factura vigente
  function facturables(cid, em) {
    return DB.ots.filter(function (o) {
      return ['entregada', 'cerrada'].indexOf(o.estado) >= 0 && !o.resultado && o.cotizacion && o.cotizacion.respuesta && o.cotizacion.respuesta.aprobada && neto(o.cotizacion) > 0 && !facDe(o) && (!cid || o.clienteId === cid) && (!em || o.emisoraId === em);
    });
  }
  function sigNumero(em) { return DB.facturas.filter(function (fa) { return fa.emisoraId === em; }).reduce(function (a, fa) { return Math.max(a, fa.numero); }, 0) + 1; }
  function facVisibles() { return ME.rol === 'jefe' ? DB.facturas : isCli() ? DB.facturas.filter(function (fa) { return fa.clienteId === ME.clienteId; }) : []; }
  function sumaSaldo(l) { return l.reduce(function (a, fa) { return a + saldo(fa); }, 0); }

  // ------------------------------------------------------------ salidas no conformes
  function ncVencida(x) { return x.estado !== 'cumplida' && !!x.fechaProgramada && isoDia(x.fechaProgramada) < hoy(); }
  function ncAbiertas() { return (DB.nc || []).filter(function (x) { return x.estado !== 'cumplida'; }); }
  function ncBadge(x) { return '<span class="badge nc-' + x.estado + '">' + C.NC_ESTADO[x.estado] + '</span>' + (ncVencida(x) ? ' <span class="badge nc-vencida">Vencida</span>' : ''); }
  function ncDe(o) { return (DB.nc || []).filter(function (x) { return x.otId === o.id; }); }
  // Crea una no conformidad (también desde «Devolver al técnico» en control de calidad)
  function crearNC(d) {
    var x = { id: 'NC-' + new Date().getFullYear() + '-' + String(DB.seqNC++).padStart(3, '0'), otId: d.otId || null, equipoId: d.otId ? getOT(d.otId).equipoId : null, fecha: d.fecha || nowISO(), proceso: d.proceso, origen: d.origen, tipo: d.tipo,
      hallazgo: d.hallazgo, accionInmediata: d.accionInmediata || '', causaRaiz: d.causaRaiz || '', accion: d.accion || '', responsableId: d.responsableId || null, fechaProgramada: d.fechaProgramada || null, fechaReal: d.fechaReal || null,
      verificacion: d.verificacion || '', eficacia: d.eficacia || '', estado: d.estado || 'abierta', user: ME.id, creada: nowISO(), historial: [] };
    DB.nc.push(x);
    x.historial.push({ fecha: nowISO(), user: ME.id, accion: 'No conformidad registrada', detalle: x.hallazgo });
    if (x.otId) log(getOT(x.otId), 'No conformidad registrada', x.id + ' · ' + C.NC_ORIGEN[x.origen] + ' · ' + x.hallazgo);
    logG('No conformidad registrada', x.id + (x.otId ? ' · ' + x.otId : '') + ' · ' + x.hallazgo);
    return x;
  }

  // ------------------------------------------------------------ paginación (ninguna tabla muestra más de 50 filas)
  var PG = 50, TBL = 0;
  function paged(list, key) {
    key = key || (location.hash || '#/') + ':' + (TBL++);
    var n = Math.max(1, Math.ceil(list.length / PG)), p = Math.min(Math.max(1, UI.pg[key] || 1), n);
    var nav = list.length > PG ? '<nav class="pager" aria-label="Paginación"><button type="button" class="btn btn-g btn-sm" data-pg="' + esc(key) + '" data-p="' + (p - 1) + '"' + (p === 1 ? ' disabled' : '') + '>← Anterior</button>' +
      '<span class="small muted">Página ' + p + ' de ' + n + ' · filas ' + ((p - 1) * PG + 1) + '–' + Math.min(p * PG, list.length) + ' de ' + list.length + '</span>' +
      '<button type="button" class="btn btn-g btn-sm" data-pg="' + esc(key) + '" data-p="' + (p + 1) + '"' + (p === n ? ' disabled' : '') + '>Siguiente →</button></nav>' : '';
    return { rows: list.slice((p - 1) * PG, p * PG), nav: nav };
  }

  // ------------------------------------------------------------ credenciales
  // SHA-256 síncrono (las contraseñas nunca se guardan en texto plano)
  function sha256(str) {
    var K = [], H = [], i, j, isP = function (n) { for (var f = 2; f * f <= n; f++) if (n % f === 0) return false; return true; };
    for (i = 2, j = 0; j < 64; i++) if (isP(i)) { if (j < 8) H[j] = (Math.pow(i, 1 / 2) * 4294967296) | 0; K[j++] = (Math.pow(i, 1 / 3) * 4294967296) | 0; }
    var b = unescape(encodeURIComponent(str)), l = b.length * 8, w = [];
    for (i = 0; i < b.length; i++) w[i >> 2] |= b.charCodeAt(i) << (24 - (i % 4) * 8);
    w[l >> 5] |= 0x80 << (24 - l % 32); w[((l + 64 >> 9) << 4) + 15] = l;
    function r(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (j = 0; j < w.length; j += 16) {
      var a = H.slice(0), W = [];
      for (i = 0; i < 64; i++) {
        if (i < 16) W[i] = w[j + i] | 0;
        else W[i] = (r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10)) + W[i - 7] + (r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3)) + W[i - 16] | 0;
        var t1 = a[7] + (r(a[4], 6) ^ r(a[4], 11) ^ r(a[4], 25)) + ((a[4] & a[5]) ^ (~a[4] & a[6])) + K[i] + W[i] | 0;
        var t2 = (r(a[0], 2) ^ r(a[0], 13) ^ r(a[0], 22)) + ((a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2])) | 0;
        a = [t1 + t2 | 0].concat(a.slice(0, 7)); a[4] = a[4] + t1 | 0;
      }
      for (i = 0; i < 8; i++) H[i] = H[i] + a[i] | 0;
    }
    return H.map(function (h) { return ('00000000' + (h >>> 0).toString(16)).slice(-8); }).join('');
  }
  function passHash(u, pass) { return sha256('serteacom-ot:' + u.id + ':' + pass); }
  // Contraseñas iniciales de la maqueta, por perfil
  var DEMO_PASS = { jefe: 'Operaciones2026', tecnico: 'Tecnico2026', cliente: 'Cliente2026' };
  var LOGIN = { fails: 0, until: 0 };
  // Contraseña temporal legible (sin caracteres ambiguos como 0/O o 1/l)
  function tempPass() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', r = new Uint32Array(10), out = '';
    (window.crypto || window.msCrypto).getRandomValues(r);
    for (var i = 0; i < r.length; i++) out += abc[r[i] % abc.length];
    return out.slice(0, 5) + '-' + out.slice(5);
  }
  // Asigna una contraseña temporal: el usuario deberá cambiarla al ingresar
  function setTemp(u, motivo) {
    var p = tempPass();
    u.clave = passHash(u, p); u.cambiarClave = true; u.claveFecha = nowISO();
    UI.temp = { uid: u.id, pass: p, motivo: motivo };
    return p;
  }
  function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
  function rutDuplicado(rut, exceptoId) { var r = rutLimpio(rut); return DB.clientes.filter(function (c) { return c.id !== exceptoId && rutLimpio(c.rut) === r; })[0] || null; }
  function emailInUse(e) { e = e.toLowerCase(); return DB.users.some(function (u) { return String(u.email).toLowerCase() === e; }); }

  // ------------------------------------------------------------ migración de datos guardados
  // MIG[n] convierte datos de la versión n a la n + 1. Se aplican en cadena hasta C.VERSION.
  var MIG = {
    1: function (d) { // v1 → v2: empresas emisoras, plantas y supervisores, documentos del cliente, bitácora general
      var RUTFIX = { '96.000.001-1': '96.000.001-3', '76.000.002-2': '76.000.002-7', '96.000.003-3': '96.000.003-K' };
      d.emisoras = d.emisoras || clone(C.EMISORAS);
      d.bitacora = d.bitacora || [];
      d.clientes.forEach(function (c) {
        if (RUTFIX[c.rut]) c.rut = RUTFIX[c.rut];
        c.docsExigidos = c.docsExigidos || [];
        if (!c.plantas) {
          var u = d.users.filter(function (x) { return x.rol === 'cliente' && x.clienteId === c.id; })[0];
          c.plantas = [{ id: 'p' + c.id, nombre: 'Casa matriz', direccion: c.direccion || '', comuna: '', supervisores: [{ id: 's' + c.id, nombre: c.contacto || (u ? u.nombre : 'Contacto'), cargo: u ? u.cargo : 'Contacto', email: u ? u.email : '', telefono: '' }] }];
        }
      });
      function cl(id) { return d.clientes.filter(function (c) { return c.id === id; })[0]; }
      d.equipos.forEach(function (e) { var c = cl(e.clienteId); if (!e.plantaId && c) e.plantaId = c.plantas[0].id; });
      d.ots.forEach(function (o) {
        var c = cl(o.clienteId), e = d.equipos.filter(function (x) { return x.id === o.equipoId; })[0];
        var p = c && ((e && c.plantas.filter(function (x) { return x.id === e.plantaId; })[0]) || c.plantas[0]);
        o.emisoraId = o.emisoraId || 'em1';
        o.plantaId = o.plantaId || (p ? p.id : null);
        o.supervisorId = o.supervisorId || (p && p.supervisores[0] ? p.supervisores[0].id : null);
        if (!o.docs) {
          o.docs = docsIni(c || {});
          if (o.ocCliente) o.docs.OC = { estado: 'recibido', numero: o.ocCliente, fecha: (o.cotizacion && o.cotizacion.respuesta && o.cotizacion.respuesta.fecha) || o.creada, archivo: null };
        }
        delete o.ocCliente;
      });
    }
  };

  MIG[2] = function (d) { // v2 → v3: criticidad con los niveles de Serteacom (la antigua «crítica» pasa a «urgente») y TAG interno
    d.ots.forEach(function (o) { if (o.prioridad === 'critica') o.prioridad = 'urgente'; if (!o.prioridad) o.prioridad = 'normal'; });
    d.seqTag = d.seqTag || 1;
  };

  MIG[3] = function (d) { // v3 → v4: presupuesto en UF o CLP, catálogo de trabajos y cambios de plazo
    if (!d.catalogo) d.catalogo = clone(C.CATALOGO);
    if (d.valorUF === undefined) d.valorUF = null;
    d.ots.forEach(function (o) {
      var q = o.cotizacion; if (!q) return;
      q.items = (q.items || []).map(function (i) { return { codigo: i.codigo || '', desc: i.desc, cant: i.cant, unit: i.unit != null ? i.unit : i.precio, recargo: !!i.recargo, recargoPct: i.recargoPct || 0 }; });
      q.moneda = q.moneda || 'CLP'; if (q.valorUF === undefined) { q.valorUF = null; q.fechaUF = null; }
      if (q.formaPago === undefined) q.formaPago = '';
      if (!q.emisoraId) q.emisoraId = o.emisoraId;
      q.cambiosPlazo = q.cambiosPlazo || [];
      if (q.vendedorId === undefined) q.vendedorId = null;
      if (q.lugarEntrega === undefined) q.lugarEntrega = '';
      if (q.atencionA === undefined) q.atencionA = '';
      if (q.ultimaReparacion === undefined) q.ultimaReparacion = null;
    });
  };

  MIG[4] = function (d) { // v4 → v5: facturación y cobranza
    d.facturas = d.facturas || [];
    d.ots.forEach(function (o) { if (o.facturaId === undefined) o.facturaId = null; });
  };

  MIG[5] = function (d) { // v5 → v6: garantía enlazada y cierres sin reparación
    d.ots.forEach(function (o) { if (!o.reingresos) o.reingresos = []; if (o.garantiaDe === undefined) o.garantiaDe = null; });
  };

  MIG[6] = function (d) { // v6 → v7: salidas no conformes
    d.nc = d.nc || []; d.seqNC = d.seqNC || 1;
  };

  MIG[7] = function (d) { // v7 → v8: maestros (tipos de equipo, marcas) y proveedores
    // Los tipos y marcas ya escritos en equipos y catálogo se cargan al maestro, sin repetir nombres equivalentes
    if (!d.maestros) d.maestros = C.maestrosDe(d.equipos, d.catalogo);
    if (!d.proveedores) d.proveedores = C.PROVEEDORES.map(function (x) { return JSON.parse(JSON.stringify(x)); });
  };

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY) || localStorage.getItem(OLDKEY); } catch (e) {}
    try { if (raw) DB = JSON.parse(raw); } catch (e) { DB = null; }
    if (!DB || !(DB.v >= 1) || DB.v > C.VERSION) { DB = C.seed(); save(); }
    else if (DB.v < C.VERSION) {
      var desde = DB.v;
      try {
        while (DB.v < C.VERSION) { MIG[DB.v](DB); DB.v++; }
        UI.aviso = 'Sus datos guardados se actualizaron de la versión ' + desde + ' a la ' + C.VERSION + ' del sistema, sin perder órdenes ni usuarios.';
      } catch (e) {
        DB = C.seed();
        UI.aviso = 'No se pudieron actualizar los datos guardados de la versión ' + desde + '. Se restablecieron los datos de demostración.';
      }
      save();
      try { localStorage.removeItem(OLDKEY); } catch (e) {}
    }
    var mig = false;
    DB.users.forEach(function (u) { if (!u.clave) { u.clave = passHash(u, DEMO_PASS[u.rol]); mig = true; } });
    if (mig) save();
    var uid = null; try { uid = localStorage.getItem(UKEY); } catch (e) {}
    ME = uid ? byId(DB.users, uid) : null;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { toast('No se pudo guardar en este navegador; los cambios se perderán al recargar.'); } }
  function setMe(id) { ME = id ? byId(DB.users, id) : null; try { if (id) localStorage.setItem(UKEY, id); else localStorage.removeItem(UKEY); } catch (e) {} }

  function toast(t) {
    var el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = t;
    document.body.appendChild(el); setTimeout(function () { el.remove(); }, 3200);
  }

  // ------------------------------------------------------------ permisos y reglas
  function visibleOTs() {
    return DB.ots.filter(function (o) {
      if (ME.rol === 'jefe') return true;
      if (ME.rol === 'tecnico') return o.tecnicoId === ME.id;
      return o.clienteId === ME.clienteId;
    }).sort(function (a, b) { return lastUpd(b) - lastUpd(a); });
  }
  function canSee(o) { return o && visibleOTs().indexOf(o) >= 0; }
  function lastUpd(o) { var h = o.historial[o.historial.length - 1]; return new Date(h ? h.fecha : o.creada).getTime(); }
  function myTurn(o) {
    var w = (C.ST[o.estado] || {}).who;
    if (!w || w !== ME.rol) return false;
    if (ME.rol === 'tecnico') return o.tecnicoId === ME.id;
    if (ME.rol === 'cliente') return o.clienteId === ME.clienteId;
    return true;
  }
  function waitingFor(o) {
    var w = C.ST[o.estado].who;
    if (isCli() && o.estado === 'revision') return 'Técnico: ' + user(o.tecnicoId).nombre;
    if (w === 'jefe') return 'Jefe de operaciones';
    if (w === 'tecnico') return 'Técnico: ' + user(o.tecnicoId).nombre;
    if (w === 'cliente') return 'Cliente: ' + cli(o.clienteId).nombre;
    return null;
  }
  function sla(o) {
    if (!o.plazoCompromiso) return { c: 'sla-na', t: 'Sin plazo aún' };
    var end = o.fechas.entregada || o.fechas.despacho;
    var lim = new Date(o.plazoCompromiso).getTime();
    if (end) { var ok = new Date(end).getTime() <= lim + DAY / 2; return { c: ok ? 'sla-ok' : 'sla-bad', t: ok ? 'Cumplido' : 'Entregado con atraso' }; }
    var d = (lim - Date.now()) / DAY;
    if (d < 0) return { c: 'sla-bad', t: 'Vencido hace ' + Math.ceil(-d) + ' d' };
    if (d <= 2) return { c: 'sla-warn', t: 'Vence en ' + Math.max(1, Math.round(d)) + ' d' };
    return { c: 'sla-ok', t: 'Vence ' + fmtD(o.plazoCompromiso) };
  }
  function slaHtml(o) { var s = sla(o); return '<span class="sla ' + s.c + '"><i></i>' + esc(s.t) + '</span>'; }

  // ------------------------------------------------------------ registro de acciones
  function log(o, accion, detalle) { o.historial.push({ fecha: nowISO(), user: ME.id, accion: accion, detalle: detalle || '' }); }
  // Bitácora general: cambios que no pertenecen a una orden (clientes, empresas emisoras, maestros)
  function logG(accion, detalle) { DB.bitacora.push({ fecha: nowISO(), user: ME.id, accion: accion, detalle: detalle || '' }); }

  // ---------- Maestros: tipos de equipo y marcas
  var AVISO = null; // avisos que se agregan al mensaje de éxito de un formulario
  function avisar(t) { AVISO = AVISO ? AVISO + ' ' + t : t; }
  var MAESTRO_TXT = { tipos: { uno: 'el tipo de equipo', nuevo: 'el tipo de equipo nuevo', lista: 'Tipos de equipo', campo: 'tipo' }, marcas: { uno: 'la marca', nuevo: 'la marca nueva', lista: 'Marcas', campo: 'marca' } };
  function maestroOrden(lista) { return DB.maestros[lista].slice().sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); }); }
  // Lista desplegable con los valores del maestro y «Otro…», que muestra un campo para escribir un valor nuevo
  function selMaestro(name, lista, val, vacio) {
    var items = maestroOrden(lista);
    if (val && !items.some(function (x) { return x.nombre === val; })) items.push({ nombre: val });
    return '<select name="' + name + '" data-otro><option value="">' + vacio + '</option>' + items.map(function (x) { return '<option' + (x.nombre === val ? ' selected' : '') + '>' + esc(x.nombre) + '</option>'; }).join('') +
      '<option value="__otro">Otro…</option></select><input name="' + name + 'Otro" data-otrobox="' + name + '" hidden placeholder="Escriba el nuevo valor" style="margin-top:6px" aria-label="Nuevo valor">';
  }
  // Valida el valor elegido; aplicar() lo agrega al maestro si es nuevo (solo se llama cuando todo el formulario es válido).
  // Si lo escrito en «Otro…» ya existe (sin mayúsculas, tildes ni espacios dobles) se reutiliza el registro existente con un aviso.
  function resolverMaestro(f, campo, lista, req, actual) {
    var T = MAESTRO_TXT[lista], v = (f[campo] || '').replace(/\s+/g, ' ').trim(), otro = v === '__otro';
    if (otro) { v = (f[campo + 'Otro'] || '').replace(/\s+/g, ' ').trim(); if (!v) return err('Escriba ' + T.nuevo + ' o elija uno de la lista.'); }
    if (!v) return req ? err('Seleccione ' + T.uno + '.') : { aplicar: function () { return ''; } };
    var ex = DB.maestros[lista].filter(function (x) { return normTxt(x.nombre) === normTxt(v); })[0];
    if (!ex && !otro && v !== actual) return err('Seleccione ' + T.uno + ' de la lista o elija «Otro…».');
    return { aplicar: function () {
      if (ex) { if (otro) avisar('Aviso: «' + v + '» ya existía como «' + ex.nombre + '»; se usó el registro existente.'); return ex.nombre; }
      if (!otro) return v;
      DB.maestros[lista].push({ id: (lista === 'tipos' ? 'mt' : 'mm') + Date.now(), nombre: v });
      logG('Maestro: valor agregado', T.lista + ': «' + v + '»');
      avisar('Se agregó «' + v + '» a ' + T.lista.toLowerCase() + '.');
      return v;
    } };
  }
  // Describe los campos que cambiaron: «Campo: antes → después»
  function cambios(obj, nuevo, nombres) {
    return Object.keys(nombres).filter(function (k) { return String(obj[k] == null ? '' : obj[k]) !== String(nuevo[k] == null ? '' : nuevo[k]); })
      .map(function (k) { return nombres[k] + ': «' + (obj[k] || '—') + '» → «' + (nuevo[k] || '—') + '»'; });
  }
  function setState(o, st) { o.estado = st; o.fechas[st] = nowISO(); }
  function notify(ids, o, texto) {
    ids.forEach(function (id) { if (id && id !== ME.id) DB.notifs.push({ id: 'n' + Date.now() + Math.random().toString(16).slice(2, 6), to: id, otId: o ? o.id : null, texto: texto, fecha: nowISO(), leida: false }); });
  }
  function mail(o, ids, asunto) {
    var to = ids.map(function (id) { return user(id).email; }).join(', ');
    if (to) log(o, 'Correo enviado', asunto + ' → ' + to);
  }
  function jefes() { return DB.users.filter(function (u) { return u.rol === 'jefe'; }).map(function (u) { return u.id; }); }
  function clientUsers(cid) { return DB.users.filter(function (u) { return u.rol === 'cliente' && u.clienteId === cid; }).map(function (u) { return u.id; }); }

  // ------------------------------------------------------------ acciones (formularios)
  function validaPlanta(f, cid) {
    var pl = planta(cid, f.plantaId);
    if (!pl) return err('Seleccione la planta del cliente.');
    if ((pl.supervisores || []).length && !superv(cid, pl.id, f.supervisorId)) return err('Seleccione el supervisor de la planta.');
    var emId = ME.rol === 'jefe' ? f.emisoraId : DB.emisoras[0].id;
    if (!byId(DB.emisoras, emId)) return err('Seleccione la empresa emisora.');
    return { pl: pl, emId: emId };
  }
  // La OT nueva nace sin factura ni garantía
  function otNueva(cid, eid, f, pl, emId) {
    return Object.assign(otBase(cid, eid, f, pl, emId), { facturaId: null, garantiaDe: null, reingresos: [] });
  }
  function otBase(cid, eid, f, pl, emId) {
    var id = 'OT-' + new Date().getFullYear() + '-' + String(DB.seq++).padStart(4, '0');
    return { id: id, clienteId: cid, solicitanteId: ME.rol === 'cliente' ? ME.id : (clientUsers(cid)[0] || ME.id), equipoId: eid, servicio: f.servicio, modalidad: f.modalidad || 'taller', prioridad: f.prioridad || 'normal',
      emisoraId: emId, plantaId: pl.id, supervisorId: f.supervisorId || null, docs: docsIni(cli(cid)),
      falla: f.falla, fechaRequerida: f.fechaReq ? diaISO(f.fechaReq) : null, adjuntos: [], estado: 'solicitada', tecnicoId: null,
      creada: nowISO(), fechas: { solicitada: nowISO() }, plazoCompromiso: null, diagnostico: null, mediciones: [], repuestos: [], horas: [],
      checklist: (C.CHECK[f.servicio] || []).map(function (i) { return { item: i, ok: false }; }), avance: 0, avances: [], fotos: [], cotizacion: null, qa: null, despacho: null, evaluacion: null, mensajes: [], historial: [], garantiaHasta: null };
  }
  // TAG interno para equipos sin número de serie legible: SRT-AAAA-NNNNN, único
  function nuevoTagInterno() {
    var t, y = new Date().getFullYear();
    do { t = 'SRT-' + y + '-' + String(DB.seqTag++).padStart(5, '0'); } while (DB.equipos.some(function (e) { return e.tagInterno === t; }));
    return t;
  }
  var ACT = {
    // Recepción en taller (solo jefe): equipo que llega sin solicitud previa, con guía de despacho de ingreso
    recepcionTaller: function (o, f, form) {
      if (!f.guia) return 'Indique el número de la guía de despacho de ingreso.';
      var fe = fechaErr(f.fechaIngreso, 'la fecha de ingreso', true); if (fe) return err(fe);
      var cid = f.clienteId; if (!byId(DB.clientes, cid)) return 'Seleccione el cliente.';
      var rep = DB.ots.filter(function (x) { return x.clienteId === cid && x.recepcion && normTxt(x.recepcion.guia) === normTxt(f.guia); })[0];
      if (rep) return err('Indique otra guía: la guía N° ' + f.guia + ' de este cliente ya está registrada en la orden ' + rep.id + '.');
      var vp = validaPlanta(f, cid); if (vp.error) return vp;
      if (!f.servicio) return 'Seleccione el servicio.';
      if (!C.CRIT.some(function (c) { return c.k === f.prioridad; })) return 'Seleccione la criticidad.';
      if (f.tecnicoId && user(f.tecnicoId).rol !== 'tecnico') return 'Seleccione un técnico válido.';
      if (!f.falla) return 'Describa el estado del equipo al llegar y el trabajo solicitado.';
      var eid = f.equipoId, tag = null;
      if (eid === 'nuevo') {
        var mt = resolverMaestro(f, 'eTipo', 'tipos', true); if (mt.error) return mt;
        var mm = resolverMaestro(f, 'eMarca', 'marcas'); if (mm.error) return mm;
        if (f.tieneSerie !== 'si' && f.tieneSerie !== 'no') return 'Indique si el equipo tiene número de serie.';
        if (f.tieneSerie === 'si' && !f.eSerie) return 'Indique el número de serie o marque que el equipo no tiene serie legible.';
      } else if (!byId(DB.equipos, eid) || eq(eid).clienteId !== cid) return 'Seleccione un equipo del cliente o registre uno nuevo.';
      var gar = null; if (f.garantia) { gar = validaGarantia(f, cid, eid); if (gar.error) return gar; }
      if (eid === 'nuevo') {
        eid = 'e' + Date.now();
        var sinSerie = f.tieneSerie === 'no';
        if (sinSerie) tag = nuevoTagInterno();
        DB.equipos.push({ id: eid, clienteId: cid, plantaId: vp.pl.id, tipo: mt.aplicar(), marca: mm.aplicar(), modelo: f.eModelo || '', serie: sinSerie ? '' : f.eSerie, sinSerie: sinSerie, tagInterno: tag, potencia: f.ePot || '', tension: f.eTen || '', tag: f.eTag || '', ubicacion: f.eUbi || vp.pl.nombre });
      }
      var ot = otNueva(cid, eid, f, vp.pl, vp.emId), id = ot.id;
      ot.origen = 'recepcion';
      ot.recepcion = { guia: f.guia, fecha: diaISO(f.fechaIngreso), foto: form.__img || null, yaEnTaller: !!f.yaEnTaller, garantia: !!f.garantia, user: ME.id };
      DB.ots.push(ot);
      if (gar) enlazarGarantia(ot, gar);
      log(ot, 'Equipo recibido en taller', 'Guía de despacho de ingreso N° ' + f.guia + ' · Ingreso ' + fmtD(ot.recepcion.fecha) + ' · Servicio: ' + svc(f.servicio) + ' · Criticidad: ' + critTxt(ot.prioridad) +
        (f.yaEnTaller ? ' · El equipo ya estaba en taller' : '') + (f.garantia ? ' · Ingreso por garantía' : '') + (tag ? ' · Sin serie legible: TAG interno ' + tag : '') + (form.__img ? ' · Foto de la guía adjunta' : ''));
      if (f.tecnicoId) {
        ot.tecnicoId = f.tecnicoId;
        setState(ot, 'asignada'); setState(ot, 'diagnostico');
        log(ot, 'Recepción asignada e inicio de diagnóstico', 'Técnico: ' + user(f.tecnicoId).nombre);
        notify([f.tecnicoId], ot, 'Equipo recibido en taller: se le asignó la orden ' + id);
      }
      notify(clientUsers(cid), ot, 'Recibimos su equipo en nuestro taller (guía N° ' + f.guia + '). Orden ' + id);
      mail(ot, clientUsers(cid), 'Recepción de equipo en taller, orden ' + id);
      location.hash = tag ? '#/etiqueta/' + eid + '/' + id : '#/ot/' + id;
      return 'Recepción registrada: orden ' + id + (tag ? ' · TAG interno ' + tag : '') + '.';
    },
    nueva: function (o, f, form) {
      var cid = ME.rol === 'cliente' ? ME.clienteId : f.clienteId;
      if (!cid) return 'Seleccione un cliente.';
      var vp = validaPlanta(f, cid); if (vp.error) return vp;
      var pl = vp.pl, emId = vp.emId;
      if (!f.servicio) return 'Seleccione el servicio requerido.';
      if (!C.CRIT.some(function (c) { return c.k === f.prioridad; })) return 'Seleccione la criticidad.';
      if (f.fechaReq) { var fe = fechaErr(f.fechaReq, 'la fecha requerida'); if (fe) return err(fe); }
      var eid = f.equipoId;
      if (eid && eid !== 'nuevo' && (!byId(DB.equipos, eid) || eq(eid).clienteId !== cid)) return 'Seleccione un equipo del cliente o registre uno nuevo.';
      var gar = null; if (f.garantia) { gar = validaGarantia(f, cid, eid); if (gar.error) return gar; }
      if (eid === 'nuevo' || !eid) {
        var mt = resolverMaestro(f, 'eTipo', 'tipos', true); if (mt.error) return mt;
        var mm = resolverMaestro(f, 'eMarca', 'marcas'); if (mm.error) return mm;
        eid = 'e' + Date.now();
        DB.equipos.push({ id: eid, clienteId: cid, plantaId: pl.id, tipo: mt.aplicar(), marca: mm.aplicar(), modelo: f.eModelo || '', serie: f.eSerie || '', potencia: f.ePot || '', tension: f.eTen || '', tag: f.eTag || '', ubicacion: f.eUbi || pl.nombre });
      }
      var files = Array.prototype.map.call(form.querySelector('[name=adj]').files || [], function (x) { return x.name; });
      var ot = otNueva(cid, eid, f, pl, emId), id = ot.id;
      ot.adjuntos = files;
      if (f.oc) ot.docs.OC = { estado: 'recibido', numero: f.oc, fecha: nowISO(), archivo: null };
      DB.ots.push(ot);
      if (gar) enlazarGarantia(ot, gar);
      log(ot, ME.rol === 'cliente' ? 'Solicitud creada' : 'Solicitud creada por operaciones', 'Servicio: ' + svc(f.servicio) + ' · Planta: ' + pl.nombre + (f.oc ? ' · OC ' + f.oc : '') + (files.length ? ' · ' + files.length + ' adjunto(s)' : ''));
      notify(jefes(), ot, 'Nueva solicitud de ' + cli(cid).nombre);
      mail(ot, ME.rol === 'cliente' ? [ME.id] : clientUsers(cid), 'Confirmación de recepción de solicitud ' + id);
      location.hash = '#/ot/' + id;
      return 'Solicitud ' + id + ' enviada.';
    },
    asignar: function (o, f) {
      if (!f.tecnicoId) return 'Seleccione un técnico.';
      if (f.emisoraId && !byId(DB.emisoras, f.emisoraId)) return 'Seleccione la empresa emisora.';
      o.tecnicoId = f.tecnicoId; o.prioridad = f.prioridad || o.prioridad;
      if (f.emisoraId && f.emisoraId !== o.emisoraId) { log(o, 'Dato modificado', 'Empresa emisora: «' + emisora(o.emisoraId).razon + '» → «' + emisora(f.emisoraId).razon + '»'); o.emisoraId = f.emisoraId; }
      if (!C.CRIT.some(function (c) { return c.k === o.prioridad; })) return 'Seleccione la criticidad.';
      setState(o, 'asignada');
      log(o, 'Solicitud aceptada y asignada', 'Técnico: ' + user(f.tecnicoId).nombre + ' · Criticidad: ' + critTxt(o.prioridad) + (f.nota ? ' · Instrucción: ' + f.nota : ''));
      // Recepción en taller: el equipo ya está aquí, no se vuelve a registrar su llegada
      if (o.recepcion) { setState(o, 'diagnostico'); log(o, 'Inicio de diagnóstico', 'Equipo ya recibido en taller (guía N° ' + o.recepcion.guia + ')'); }
      if (f.nota) o.mensajes.push({ user: ME.id, texto: 'Instrucción para el técnico: ' + f.nota, interno: true, fecha: nowISO() });
      notify([f.tecnicoId], o, 'Se le asignó la orden ' + o.id);
      notify(clientUsers(o.clienteId), o, 'Su solicitud ' + o.id + ' fue aceptada');
      mail(o, clientUsers(o.clienteId), 'Solicitud aceptada');
      return 'Orden asignada a ' + user(f.tecnicoId).nombre + '.';
    },
    reasignar: function (o, f) {
      if (!f.tecnicoId || f.tecnicoId === o.tecnicoId) return 'Elija un técnico distinto.';
      var prev = o.tecnicoId; o.tecnicoId = f.tecnicoId;
      log(o, 'Orden reasignada', user(prev).nombre + ' → ' + user(f.tecnicoId).nombre);
      notify([f.tecnicoId], o, 'Se le reasignó la orden ' + o.id); notify([prev], o, 'La orden ' + o.id + ' fue reasignada');
      return 'Orden reasignada.';
    },
    rechazar: function (o, f) {
      if (!f.motivo) return 'Indique el motivo.';
      setState(o, 'rechazada'); log(o, 'Solicitud rechazada', f.motivo);
      notify(clientUsers(o.clienteId), o, 'Su solicitud ' + o.id + ' no pudo ser aceptada'); mail(o, clientUsers(o.clienteId), 'Solicitud rechazada');
      return 'Solicitud rechazada.';
    },
    cancelar: function (o, f) {
      setState(o, 'cancelada'); log(o, 'Orden cancelada', f.motivo || '');
      notify(ME.rol === 'cliente' ? jefes().concat([o.tecnicoId]) : clientUsers(o.clienteId).concat([o.tecnicoId]), o, 'La orden ' + o.id + ' fue cancelada');
      return 'Orden cancelada.';
    },
    recepcion: function (o, f) {
      setState(o, 'diagnostico');
      log(o, o.modalidad === 'taller' ? 'Equipo recibido en taller e inicio de diagnóstico' : 'Visita en terreno e inicio de diagnóstico', f.estadoLlegada || '');
      notify(jefes(), o, user(ME.id).nombre + ' inició el diagnóstico de ' + o.id);
      notify(clientUsers(o.clienteId), o, (o.modalidad === 'taller' ? 'Recibimos su equipo. ' : '') + 'Comenzó el diagnóstico de ' + o.id);
      return 'Diagnóstico iniciado.';
    },
    diagnostico: function (o, f) {
      if (!f.texto) return 'Describa el diagnóstico.';
      o.diagnostico = { texto: f.texto, causa: f.causa, recomendacion: f.recomendacion, fecha: nowISO(), user: ME.id };
      if (num(f.horas) > 0) o.horas.push({ tecId: ME.id, fecha: nowISO(), horas: num(f.horas), nota: 'Diagnóstico' });
      setState(o, 'cotizacion');
      log(o, 'Diagnóstico enviado al jefe de operaciones', f.texto);
      notify(jefes(), o, 'Diagnóstico listo para presupuestar en ' + o.id);
      return 'Diagnóstico enviado.';
    },
    cotizar: function (o, f, form) {
      if (o.estado !== 'cotizacion') return 'Elija una orden que esté en preparación de presupuesto.';
      var moneda = f.moneda === 'UF' ? 'UF' : 'CLP', valorUF = null, e;
      if (!byId(DB.emisoras, f.emisoraId)) return 'Seleccione la empresa emisora.';
      if (moneda === 'UF') {
        e = ufErr(f.valorUF); if (e) return err(e);
        valorUF = dec(f.valorUF);
        e = fechaErr(f.fechaUF, 'la fecha del valor de la UF', true); if (e) return err(e);
      }
      var items = [], problema = '';
      form.querySelectorAll('.qrow').forEach(function (r, n) {
        if (problema) return;
        var g = function (k) { var el = r.querySelector('[data-q=' + k + ']'); return el ? (el.type === 'checkbox' ? el.checked : el.value.trim()) : ''; };
        var d = g('desc'), cs = g('cant'), us = g('unit');
        if (!d && !cs && !us) return;
        var fila = 'en el ítem ' + (n + 1);
        if (!d) { problema = 'Indique la descripción ' + fila + '.'; return; }
        if (!/^\d+$/.test(cs) || +cs < 1) { problema = 'Indique una cantidad entera mayor que cero ' + fila + '.'; return; }
        var ue = moneda === 'UF' ? decErr(us, 'el unitario en UF ' + fila, 2) : montoErr(us, 'el unitario en pesos ' + fila);
        if (ue) { problema = ue; return; }
        var rec = !!g('rec'), pct = 0;
        if (rec) { pct = g('pct'); if (!/^\d{1,3}$/.test(pct) || +pct > 100) { problema = 'Indique un recargo entero entre 0 y 100 % ' + fila + '.'; return; } pct = +pct; }
        items.push({ codigo: g('codigo'), desc: d, cant: +cs, unit: moneda === 'UF' ? dec(us) : monto(us), recargo: rec, recargoPct: pct });
      });
      if (problema) return err(problema);
      if (!items.length) return 'Agregue al menos un ítem.';
      if (!formaPago(f.formaPago).k) return 'Seleccione la forma de pago.';
      if (!/^\d+$/.test(f.plazo) || +f.plazo < 1) return 'Indique el plazo de entrega en días (entero mayor que cero).';
      if (!/^\d+$/.test(f.garantia)) return 'Indique la garantía en meses (entero).';
      if (!/^\d+$/.test(f.validez) || +f.validez < 1) return 'Indique la validez en días (entero mayor que cero).';
      if (!f.vendedorId || ['jefe', 'tecnico'].indexOf(user(f.vendedorId).rol) < 0) return 'Seleccione el vendedor.';
      var ur = ultimaReparacion(o.equipoId, o.id);
      if (f.emisoraId !== o.emisoraId) { log(o, 'Dato modificado', 'Empresa emisora: «' + emisora(o.emisoraId).razon + '» → «' + emisora(f.emisoraId).razon + '»'); o.emisoraId = f.emisoraId; }
      o.cotizacion = { numero: 'PRE-' + o.id.slice(-4) + (o.cotizacion ? '-R' : ''), fecha: nowISO(), moneda: moneda, valorUF: valorUF, fechaUF: moneda === 'UF' ? diaISO(f.fechaUF) : null, items: items,
        plazoDias: +f.plazo, garantiaMeses: +f.garantia, validez: +f.validez, nota: f.nota || '', formaPago: f.formaPago, lugarEntrega: f.lugarEntrega || '', atencionA: f.atencionA || '',
        vendedorId: f.vendedorId, emisoraId: o.emisoraId, cambiosPlazo: [], ultimaReparacion: ur ? ur.fecha : null };
      if (moneda === 'UF') DB.valorUF = { valor: valorUF, fecha: diaISO(f.fechaUF), user: ME.id };
      setState(o, 'aprobacion');
      log(o, 'Presupuesto enviado al cliente', o.cotizacion.numero + ' · ' + items.length + ' ítem(s) · Neto ' + fmtMon(netoMon(o.cotizacion), moneda) + (moneda === 'UF' ? ' (UF a $' + fmtDec(valorUF) + ' del ' + fmtD(o.cotizacion.fechaUF) + ')' : '') + ' · Total ' + money(neto(o.cotizacion) * (1 + IVA)) + ' · ' + formaPago(f.formaPago).t + ' · Plazo ' + f.plazo + ' días');
      location.hash = '#/ot/' + o.id;
      notify(clientUsers(o.clienteId), o, 'Tiene un presupuesto por aprobar: ' + o.id);
      mail(o, clientUsers(o.clienteId), 'Presupuesto ' + o.cotizacion.numero);
      return 'Presupuesto enviado al cliente.';
    },
    aprobar: function (o, f) {
      o.cotizacion.respuesta = { aprobada: true, fecha: nowISO(), user: ME.id, oc: f.oc || '', comentario: f.comentario || '' };
      if (f.oc) o.docs.OC = { estado: 'recibido', numero: f.oc, fecha: nowISO(), archivo: (o.docs.OC && o.docs.OC.archivo) || null };
      o.plazoCompromiso = new Date(Date.now() + o.cotizacion.plazoDias * DAY).toISOString();
      setState(o, 'ejecucion');
      log(o, ME.rol === 'cliente' ? 'Presupuesto aprobado por el cliente' : 'Aprobación del cliente registrada por operaciones', (f.oc ? 'OC ' + f.oc : 'Sin OC') + (f.comentario ? ' · ' + f.comentario : ''));
      notify(jefes().concat([o.tecnicoId]), o, 'Presupuesto aprobado: comenzar trabajo en ' + o.id);
      return 'Presupuesto aprobado. Plazo comprometido: ' + fmtD(o.plazoCompromiso) + '.';
    },
    rechazarCot: function (o, f) {
      if (!f.motivo) return 'Indique el motivo.';
      o.cotizacion.respuesta = { aprobada: false, fecha: nowISO(), user: ME.id, comentario: f.motivo };
      setState(o, 'cotizacion');
      log(o, 'Presupuesto rechazado por el cliente', f.motivo);
      notify(jefes(), o, 'El cliente rechazó el presupuesto de ' + o.id);
      return 'Presupuesto rechazado. Operaciones revisará su comentario.';
    },
    // Cierre sin reparación: «De baja» o «Devuelto sin reparar». Pasa por coordinación de entrega y luego se cierra
    sinReparar: function (o, f) {
      if (ME.rol === 'tecnico') return 'Elija otra acción: el cierre sin reparación lo registra operaciones o el cliente.';
      if (!RESULTADOS[f.tipo]) return 'Seleccione el tipo de cierre.';
      var ok = ME.rol === 'cliente' ? ['aprobacion'] : ['diagnostico', 'cotizacion', 'aprobacion'];
      if (ok.indexOf(o.estado) < 0) return 'Elija una orden en ' + (ME.rol === 'cliente' ? 'espera de su aprobación' : 'diagnóstico, presupuesto o aprobación') + '.';
      if (ME.rol === 'cliente' && f.tipo !== 'devuelto') return 'Elija «Devuelto sin reparar».';
      if (!f.motivo) return 'Indique el motivo.';
      o.resultado = f.tipo; o.resultadoMotivo = f.motivo; o.resultadoFecha = nowISO(); o.resultadoUser = ME.id;
      if (o.cotizacion && o.estado === 'aprobacion') o.cotizacion.respuesta = { aprobada: false, fecha: nowISO(), user: ME.id, comentario: RESULTADOS[f.tipo] + ': ' + f.motivo };
      setState(o, 'despacho');
      log(o, f.tipo === 'baja' ? 'Equipo dado de baja (sin reparación posible)' : 'Equipo devuelto sin reparar', 'Motivo: ' + f.motivo + ' · Pasa a coordinación de entrega');
      notify(ME.rol === 'cliente' ? jefes().concat([o.tecnicoId]) : clientUsers(o.clienteId).concat([o.tecnicoId]), o, RESULTADOS[f.tipo] + ' en ' + o.id + ': coordinar la entrega del equipo');
      mail(o, clientUsers(o.clienteId), RESULTADOS[f.tipo] + ': coordinación de entrega');
      return RESULTADOS[f.tipo] + '. La orden pasa a coordinación de entrega.';
    },
    avance: function (o, f) {
      var p = Math.max(0, Math.min(100, num(f.pct)));
      o.avance = p; o.avances.push({ fecha: nowISO(), pct: p, nota: f.nota || '', user: ME.id });
      log(o, 'Avance registrado', p + '%' + (f.nota ? ' · ' + f.nota : ''));
      return 'Avance registrado.';
    },
    medicion: function (o, f) {
      if (!f.param || !f.valor) return 'Complete parámetro y valor.';
      o.mediciones.push({ param: f.param, valor: f.valor, unidad: f.unidad || '', etapa: f.etapa, fecha: nowISO(), user: ME.id });
      log(o, 'Medición registrada', f.param + ' (' + f.etapa + '): ' + f.valor + ' ' + (f.unidad || ''));
      return 'Medición guardada.';
    },
    repuesto: function (o, f) {
      if (!f.desc) return 'Indique el repuesto.';
      var tipo = o.estado === 'diagnostico' ? 'estimado' : 'usado';
      o.repuestos.push({ desc: f.desc, cant: num(f.cant) || 1, fecha: nowISO(), user: ME.id, tipo: tipo });
      log(o, tipo === 'estimado' ? 'Repuesto estimado' : 'Repuesto utilizado', (num(f.cant) || 1) + ' × ' + f.desc);
      return 'Repuesto agregado.';
    },
    horas: function (o, f) {
      if (!(num(f.horas) > 0)) return 'Indique las horas.';
      o.horas.push({ tecId: ME.id, fecha: nowISO(), horas: num(f.horas), nota: f.nota || '' });
      log(o, 'Horas registradas', num(f.horas) + ' h' + (f.nota ? ' · ' + f.nota : ''));
      return 'Horas registradas.';
    },
    enviarQA: function (o, f) {
      if (o.avance < 100) return 'Registre un avance de 100% antes de enviar a control de calidad.';
      var pend = o.checklist.filter(function (c) { return !c.ok; }).length;
      if (pend && !f.confirma) return 'Quedan ' + pend + ' tareas sin marcar. Márquelas o confirme que no aplican.';
      setState(o, 'revision');
      log(o, 'Trabajo enviado a control de calidad', (f.nota || '') + (pend ? ' · ' + pend + ' tarea(s) marcadas como no aplica' : ''));
      notify(jefes(), o, 'Trabajo terminado: revisar ' + o.id);
      return 'Enviado al jefe de operaciones.';
    },
    aprobarQA: function (o, f) {
      o.qa = { resultado: 'aprobado', obs: f.obs || 'Conforme.', fecha: nowISO(), user: ME.id };
      setState(o, 'despacho');
      log(o, 'Control de calidad aprobado', o.qa.obs);
      notify(clientUsers(o.clienteId), o, 'Su equipo de ' + o.id + ' está listo. Coordine la entrega.');
      notify([o.tecnicoId], o, 'Control de calidad aprobado en ' + o.id);
      mail(o, clientUsers(o.clienteId), 'Equipo listo para entrega e informe técnico disponible');
      return 'Cliente notificado para coordinar la entrega.';
    },
    // No conformidad: alta o edición. «Cumplida» exige causa raíz, acción, responsable y verificación
    nc: function (o, f) {
      var x = f.id ? byId(DB.nc, f.id) : null;
      if (f.id && !x) return 'Elija una no conformidad existente.';
      if (!f.hallazgo) return 'Describa el hallazgo.';
      if (C.NC_PROCESOS.indexOf(f.proceso) < 0) return 'Seleccione el proceso.';
      if (!C.NC_ORIGEN[f.origen]) return 'Seleccione el origen.';
      if (!C.NC_TIPO[f.tipo]) return 'Seleccione el tipo de acción.';
      if (!C.NC_ESTADO[f.estado]) return 'Seleccione el estado.';
      if (f.otId && !getOT(f.otId)) return 'Seleccione una orden existente.';
      var e = fechaErr(f.fecha, 'la fecha de detección', true); if (e) return err(e);
      if (f.fechaProgramada) { e = fechaErr(f.fechaProgramada, 'la fecha programada'); if (e) return err(e); if (f.fechaProgramada < f.fecha) return 'Indique una fecha programada igual o posterior a la detección.'; }
      if (f.responsableId && ['jefe', 'tecnico'].indexOf(user(f.responsableId).rol) < 0) return 'Seleccione un responsable de Serteacom.';
      if (f.estado === 'cumplida') {
        var falta = [];
        if (!f.causaRaiz) falta.push('causa raíz');
        if (!f.accion) falta.push('acción correctiva');
        if (!f.responsableId) falta.push('responsable');
        if (!f.verificacion) falta.push('verificación de la eficacia');
        if (falta.length) return err('Complete antes de marcar «Cumplida»: ' + falta.join(', ') + '.');
        if (!f.fechaReal) f.fechaReal = hoy();
      }
      if (f.fechaReal) { e = fechaErr(f.fechaReal, 'la fecha real de cierre', true); if (e) return err(e); if (f.fechaReal < f.fecha) return 'Indique una fecha real igual o posterior a la detección.'; }
      var d = { otId: f.otId || null, fecha: diaISO(f.fecha), proceso: f.proceso, origen: f.origen, tipo: f.tipo, hallazgo: f.hallazgo, accionInmediata: f.accionInmediata || '', causaRaiz: f.causaRaiz || '', accion: f.accion || '',
        responsableId: f.responsableId || null, fechaProgramada: f.fechaProgramada ? diaISO(f.fechaProgramada) : null, fechaReal: f.fechaReal ? diaISO(f.fechaReal) : null, verificacion: f.verificacion || '', eficacia: f.eficacia || '', estado: f.estado };
      if (!x) { x = crearNC(d); location.hash = '#/nc/' + x.id; return 'No conformidad ' + x.id + ' registrada.'; }
      var vis = function (n) { return { otId: n.otId || '', fecha: isoDia(n.fecha), proceso: n.proceso, origen: C.NC_ORIGEN[n.origen], tipo: C.NC_TIPO[n.tipo], hallazgo: n.hallazgo, accionInmediata: n.accionInmediata, causaRaiz: n.causaRaiz, accion: n.accion,
        responsableId: n.responsableId ? user(n.responsableId).nombre : '', fechaProgramada: isoDia(n.fechaProgramada), fechaReal: isoDia(n.fechaReal), verificacion: n.verificacion, eficacia: n.eficacia === 'eficaz' ? 'Eficaz' : n.eficacia === 'noeficaz' ? 'No eficaz' : '', estado: C.NC_ESTADO[n.estado] }; };
      var ch = cambios(vis(x), vis(d), { otId: 'Orden', fecha: 'Fecha de detección', proceso: 'Proceso', origen: 'Origen', tipo: 'Tipo', hallazgo: 'Hallazgo', accionInmediata: 'Acción inmediata', causaRaiz: 'Causa raíz', accion: 'Acción', responsableId: 'Responsable', fechaProgramada: 'Fecha programada', fechaReal: 'Fecha real', verificacion: 'Verificación', eficacia: 'Eficacia', estado: 'Estado' });
      if (!ch.length) return 'Elija algún dato para modificar: no hubo cambios.';
      var cierra = d.estado === 'cumplida' && x.estado !== 'cumplida';
      Object.keys(d).forEach(function (k) { x[k] = d[k]; });
      x.equipoId = x.otId ? getOT(x.otId).equipoId : null;
      x.historial.push({ fecha: nowISO(), user: ME.id, accion: cierra ? 'No conformidad cumplida' : 'No conformidad modificada', detalle: ch.join(' · ') });
      if (x.otId) log(getOT(x.otId), cierra ? 'No conformidad cumplida' : 'No conformidad modificada', x.id + ' · ' + ch.join(' · '));
      logG(cierra ? 'No conformidad cumplida' : 'No conformidad modificada', x.id + ' · ' + ch.join(' · '));
      return 'No conformidad ' + x.id + ' actualizada.';
    },
    devolverQA: function (o, f) {
      if (!f.obs) return 'Indique qué debe corregirse.';
      o.qa = { resultado: 'devuelto', obs: f.obs, fecha: nowISO(), user: ME.id };
      o.avance = 90; setState(o, 'ejecucion');
      log(o, 'Devuelto al técnico desde control de calidad', f.obs);
      o.mensajes.push({ user: ME.id, texto: 'Observación de control de calidad: ' + f.obs, interno: true, fecha: nowISO() });
      notify([o.tecnicoId], o, 'Control de calidad con observaciones en ' + o.id);
      if (f.registrarNC) {
        var x = crearNC({ otId: o.id, proceso: 'Control de calidad', origen: 'producto', tipo: 'correctiva', hallazgo: f.obs, accionInmediata: 'Devuelto al técnico para corrección', responsableId: o.tecnicoId });
        return 'Devuelto al técnico. No conformidad ' + x.id + ' registrada.';
      }
      return 'Devuelto al técnico.';
    },
    // Cambio del plazo de entrega comprometido: queda en el historial con su motivo; no cambia la etapa
    plazo: function (o, f) {
      if (ST_PLAZO.indexOf(o.estado) < 0 || !o.plazoCompromiso) return 'Elija una orden aprobada que aún no se entrega.';
      var e = fechaErr(f.fechaPlazo, 'la nueva fecha de entrega'); if (e) return err(e);
      if (f.fechaPlazo < hoy()) return 'Indique una nueva fecha de entrega desde hoy en adelante.';
      if (f.fechaPlazo === isoDia(o.plazoCompromiso)) return 'Elija una fecha distinta de la actual.';
      if (!f.motivo) return 'Indique el motivo del cambio de plazo.';
      var antes = o.plazoCompromiso, despues = new Date(f.fechaPlazo + 'T18:00').toISOString();
      o.plazoCompromiso = despues;
      o.cotizacion.cambiosPlazo = o.cotizacion.cambiosPlazo || [];
      o.cotizacion.cambiosPlazo.push({ antes: antes, despues: despues, motivo: f.motivo, user: ME.id, fecha: nowISO() });
      log(o, 'Plazo de entrega modificado', fmtD(antes) + ' → ' + fmtD(despues) + ' · Motivo: ' + f.motivo);
      notify(clientUsers(o.clienteId).concat([o.tecnicoId]), o, 'Nuevo plazo de entrega para ' + o.id + ': ' + fmtD(despues));
      mail(o, clientUsers(o.clienteId), 'Cambio de plazo de entrega');
      return 'Plazo de entrega actualizado.';
    },
    catalogo: function (o, f) {
      if (!f.codigo || !f.desc) return 'Complete código y descripción.';
      var dup = DB.catalogo.filter(function (x) { return x.id !== f.id && normTxt(x.codigo) === normTxt(f.codigo); })[0];
      if (dup) return err('Indique otro código: «' + dup.codigo + '» ya existe en el catálogo.');
      var moneda = f.moneda === 'UF' ? 'UF' : 'CLP';
      var pe = moneda === 'UF' ? decErr(f.precio, 'el precio en UF', 2) : montoErr(f.precio, 'el precio en pesos'); if (pe) return err(pe);
      var min = null, max = null, fac = f.unidad === 'HP' ? HP_KW : 1;
      if (f.potMin || f.potMax) {
        var e1 = decErr(f.potMin || '0', 'la potencia mínima', 2) || decErr(f.potMax, 'la potencia máxima', 2); if (e1) return err(e1);
        min = Math.round(dec(f.potMin || '0') * fac * 10) / 10; max = Math.round(dec(f.potMax) * fac * 10) / 10;
        if (min > max) return 'Indique una potencia mínima menor o igual a la máxima.';
      }
      var it0 = f.id && byId(DB.catalogo, f.id), mt = resolverMaestro(f, 'tipoEquipo', 'tipos', false, it0 ? it0.tipoEquipo : null); if (mt.error) return mt;
      var nuevo = { codigo: f.codigo.toUpperCase(), desc: f.desc, tipoEquipo: mt.aplicar(), potMin: min, potMax: max, moneda: moneda, precio: moneda === 'UF' ? dec(f.precio) : monto(f.precio) };
      var it = f.id && byId(DB.catalogo, f.id);
      if (it) {
        var vis = function (x) { return { codigo: x.codigo, desc: x.desc, tipoEquipo: x.tipoEquipo, potMin: x.potMin == null ? '' : fmtDec(x.potMin), potMax: x.potMax == null ? '' : fmtDec(x.potMax), moneda: x.moneda, precio: fmtMon(x.precio, x.moneda) }; };
        var ch = cambios(vis(it), vis(nuevo), { codigo: 'Código', desc: 'Descripción', tipoEquipo: 'Tipo de equipo', potMin: 'Potencia mínima (kW)', potMax: 'Potencia máxima (kW)', moneda: 'Moneda', precio: 'Precio' });
        if (!ch.length) return 'Elija algún dato para modificar: no hubo cambios.';
        Object.keys(nuevo).forEach(function (k) { it[k] = nuevo[k]; });
        logG('Trabajo del catálogo modificado', it.codigo + ' · ' + ch.join(' · '));
      } else { nuevo.id = 'k' + Date.now(); DB.catalogo.push(nuevo); logG('Trabajo agregado al catálogo', nuevo.codigo + ' · ' + nuevo.desc + ' · ' + fmtMon(nuevo.precio, moneda)); }
      UI.editCat = null;
      return 'Catálogo actualizado.';
    },
    // Factura: 1 documento para 1 o más OT del mismo cliente y empresa emisora
    factura: function (o, f, form) {
      var em = byId(DB.emisoras, f.emisoraId), c = byId(DB.clientes, f.clienteId);
      if (!em) return 'Seleccione la empresa emisora.';
      if (!c) return 'Seleccione el cliente.';
      var ids = Array.prototype.filter.call(form.querySelectorAll('[data-facot]'), function (x) { return x.checked; }).map(function (x) { return x.value; });
      if (!ids.length) return 'Seleccione al menos una orden para facturar.';
      var ok = facturables(c.id, em.id), ots = ids.map(getOT);
      var malas = ids.filter(function (id, i) { return ok.indexOf(ots[i]) < 0; });
      if (malas.length) return err('Elija otras órdenes: ' + malas.join(', ') + ' no se puede(n) facturar (deben estar entregadas, ser del mismo cliente y empresa emisora, con presupuesto aprobado y sin factura vigente).');
      if (!/^\d{1,10}$/.test(f.numero) || +f.numero < 1) return 'Indique el número de factura como entero positivo.';
      var num = +f.numero, dup = DB.facturas.filter(function (x) { return x.emisoraId === em.id && x.numero === num; })[0];
      if (dup) return err('Indique otro número: la factura N° ' + num + ' de ' + em.razon + ' ya existe (' + C.FAC_EST[dup.estado].toLowerCase() + '). Los números no se repiten ni se reutilizan.');
      var e = fechaErr(f.fecha, 'la fecha de emisión', true); if (e) return err(e);
      if (!formaPago(f.formaPago).k) return 'Seleccione la forma de pago.';
      var calc = ots.reduce(function (a, x) { return a + neto(x.cotizacion); }, 0);
      e = montoErr(f.neto, 'el neto'); if (e) return err(e);
      var nt = monto(f.neto);
      if (nt <= 0) return 'Indique un neto mayor que cero.';
      if (nt !== calc && !f.motivoAjuste) return 'Indique el motivo del ajuste: el neto (' + money(nt) + ') difiere de la suma de los presupuestos aprobados (' + money(calc) + ').';
      var falta = []; ots.forEach(function (x) { docsFaltan(x).forEach(function (k) { falta.push(x.id + ': ' + k); }); });
      if (falta.length && !f.excepcion) return err('Registre los documentos faltantes antes de facturar: ' + c.nombre + ' exige ' + (c.docsExigidos || []).join(' y ') + ' y falta ' + falta.join('; ') + '. Si corresponde, autorice una excepción con motivo.');
      if (falta.length && !f.motivoExcepcion) return 'Indique el motivo de la excepción por documentos faltantes.';
      var iva = Math.round(nt * IVA), fe = diaISO(f.fecha);
      var fa = { id: 'fa' + Date.now(), numero: num, emisoraId: em.id, clienteId: c.id, otIds: ids, fecha: fe, neto: nt, netoOriginal: calc, ajusteMotivo: nt !== calc ? f.motivoAjuste : '', iva: iva, total: nt + iva,
        formaPago: f.formaPago, vence: new Date(new Date(fe).getTime() + formaPago(f.formaPago).dias * DAY).toISOString(), oc: f.oc || '', hes: f.hes || '', estado: 'emitida', factoring: null, anulacion: null, pagos: [],
        excepcionDocs: falta.length ? { motivo: f.motivoExcepcion, faltan: falta, user: ME.id, fecha: nowISO() } : null, user: ME.id, creada: nowISO() };
      DB.facturas.push(fa);
      var det = 'Factura N° ' + num + ' de ' + em.razon + ' · Neto ' + money(nt) + ' · Total ' + money(fa.total) + ' · Vence ' + fmtD(fa.vence) + (ids.length > 1 ? ' · incluye ' + ids.join(', ') : '');
      ots.forEach(function (x) {
        x.facturaId = fa.id;
        log(x, 'Factura emitida', det);
        if (fa.ajusteMotivo) log(x, 'Neto de factura ajustado', money(calc) + ' → ' + money(nt) + ' · Motivo: ' + fa.ajusteMotivo);
        if (fa.excepcionDocs) log(x, 'Excepción por documentos faltantes', falta.join('; ') + ' · Motivo: ' + f.motivoExcepcion);
      });
      logG('Factura emitida', det + (fa.ajusteMotivo ? ' · Ajuste: ' + fa.ajusteMotivo : '') + (fa.excepcionDocs ? ' · Excepción por documentos: ' + f.motivoExcepcion : ''));
      notify(clientUsers(c.id), null, 'Nueva factura N° ' + num + ' de ' + em.razon + ' por ' + money(fa.total));
      UI.fac = null;
      location.hash = '#/factura/' + fa.id;
      return 'Factura N° ' + num + ' emitida.';
    },
    pago: function (o, f, form) {
      var fa = byId(DB.facturas, form.getAttribute('data-fid'));
      if (!fa) return 'Elija una factura.';
      if (fa.estado === 'anulada') return 'Elija una factura vigente: esta está anulada.';
      if (fa.estado === 'factoring') return 'Elija otra factura: esta fue cedida a factoring y la cobra la empresa de factoring.';
      var s = saldo(fa);
      if (s <= 0) return 'Elija otra factura: esta no tiene saldo pendiente.';
      var e = montoErr(f.monto, 'el monto del pago'); if (e) return err(e);
      var m = monto(f.monto);
      if (m <= 0) return 'Indique un monto mayor que cero.';
      if (m > s) return err('Indique un monto menor o igual al saldo (' + money(s) + '): no se puede pagar más de lo adeudado.');
      e = fechaErr(f.fecha, 'la fecha del pago', true); if (e) return err(e);
      if (f.fecha < isoDia(fa.fecha)) return 'Indique una fecha de pago igual o posterior a la emisión (' + fmtD(fa.fecha) + ').';
      if (C.MEDIOS_PAGO.indexOf(f.medio) < 0) return 'Seleccione el medio de pago.';
      fa.pagos.push({ fecha: diaISO(f.fecha), monto: m, medio: f.medio, ref: f.ref || '', user: ME.id, registrado: nowISO() });
      fa.estado = estadoFac(fa);
      var det = 'Factura N° ' + fa.numero + ' · ' + money(m) + ' · ' + f.medio + (f.ref ? ' ' + f.ref : '') + ' · Saldo ' + money(saldo(fa));
      fa.otIds.forEach(function (id) { var x = getOT(id); if (x) log(x, 'Pago registrado', det); });
      logG('Pago registrado', det);
      return fa.estado === 'pagada' ? 'Pago registrado. La factura quedó pagada.' : 'Pago registrado. Saldo: ' + money(saldo(fa)) + '.';
    },
    factoring: function (o, f, form) {
      var fa = byId(DB.facturas, form.getAttribute('data-fid'));
      if (!fa || fa.estado === 'anulada' || fa.estado === 'factoring' || saldo(fa) <= 0) return 'Elija una factura vigente, con saldo y no cedida.';
      if (!f.empresa) return 'Indique la empresa de factoring.';
      var e = rutErr(f.rut, 'de la empresa de factoring'); if (e) return err(e);
      e = fechaErr(f.fecha, 'la fecha de cesión', true); if (e) return err(e);
      if (f.fecha < isoDia(fa.fecha)) return 'Indique una fecha de cesión igual o posterior a la emisión (' + fmtD(fa.fecha) + ').';
      fa.factoring = { empresa: f.empresa, rut: rutFmt(f.rut), fecha: diaISO(f.fecha), user: ME.id };
      fa.estado = estadoFac(fa);
      var det = 'Factura N° ' + fa.numero + ' · ' + f.empresa + ' (RUT ' + rutFmt(f.rut) + ') · ' + fmtD(fa.factoring.fecha);
      fa.otIds.forEach(function (id) { var x = getOT(id); if (x) log(x, 'Factura cedida a factoring', det); });
      logG('Factura cedida a factoring', det);
      return 'Factura cedida a factoring. Sale de cuentas por cobrar.';
    },
    anularFactura: function (o, f, form) {
      var fa = byId(DB.facturas, form.getAttribute('data-fid'));
      if (!fa || fa.estado === 'anulada') return 'Elija una factura vigente.';
      if (fa.pagos.length) return 'Elija otra acción: la factura tiene pagos registrados y no se puede anular.';
      if (fa.estado === 'factoring') return 'Elija otra acción: la factura está cedida a factoring.';
      if (!f.motivo) return 'Indique el motivo de la anulación.';
      fa.anulacion = { motivo: f.motivo, fecha: nowISO(), user: ME.id };
      fa.estado = 'anulada';
      var det = 'Factura N° ' + fa.numero + ' de ' + emisora(fa.emisoraId).razon + ' · Motivo: ' + f.motivo + ' · La orden queda libre para volver a facturarse';
      fa.otIds.forEach(function (id) { var x = getOT(id); if (x) log(x, 'Factura anulada', det); });
      logG('Factura anulada', det);
      return 'Factura anulada. Sus órdenes pueden volver a facturarse.';
    },
    reaviso: function (o) {
      notify(clientUsers(o.clienteId), o, 'Recordatorio: su equipo de ' + o.id + ' está listo para entrega.');
      mail(o, clientUsers(o.clienteId), 'Recordatorio de entrega');
      return 'Recordatorio enviado al cliente.';
    },
    coordinar: function (o, f) {
      if (!f.fecha) return 'Indique la fecha.';
      var fe = fechaErr(f.fecha, 'la fecha de entrega'); if (fe) return err(fe);
      o.despacho = { tipo: f.tipo, fechaPropuesta: new Date(f.fecha + 'T10:00').toISOString(), direccion: f.tipo === 'retiro' ? 'Retiro en taller Serteacom, Colina' : f.direccion, contacto: f.contacto || '', user: ME.id, fecha: nowISO() };
      setState(o, 'coordinado');
      log(o, ME.rol === 'cliente' ? 'Entrega coordinada por el cliente' : 'Entrega coordinada por operaciones', (f.tipo === 'retiro' ? 'Retiro en taller' : 'Despacho a ' + f.direccion) + ' · ' + fmtD(o.despacho.fechaPropuesta));
      notify(ME.rol === 'cliente' ? jefes() : clientUsers(o.clienteId), o, 'Entrega coordinada para ' + fmtD(o.despacho.fechaPropuesta) + ' (' + o.id + ')');
      return 'Entrega coordinada.';
    },
    despachar: function (o, f) {
      if (f.fecha) { var fe = fechaErr(f.fecha, 'la fecha de entrega', true); if (fe) return err(fe); }
      o.despacho.guia = f.guia || ''; o.despacho.transportista = f.transportista || ''; o.despacho.fechaEntrega = f.fecha ? new Date(f.fecha + 'T12:00').toISOString() : nowISO();
      setState(o, 'entregada');
      log(o, o.despacho.tipo === 'retiro' ? 'Equipo retirado por el cliente' : 'Equipo despachado', (f.guia ? 'Guía ' + f.guia : '') + (f.transportista ? ' · ' + f.transportista : ''));
      notify(clientUsers(o.clienteId), o, 'Su equipo de ' + o.id + ' fue ' + (o.despacho.tipo === 'retiro' ? 'entregado' : 'despachado') + '. Confirme la recepción.');
      mail(o, clientUsers(o.clienteId), 'Aviso de despacho');
      return 'Entrega registrada.';
    },
    recepcionCliente: function (o, f) {
      o.evaluacion = { nota: num(f.nota) || null, comentario: f.comentario || '', fecha: nowISO() };
      // Sin reparación no hay garantía
      if (!o.resultado) o.garantiaHasta = new Date(Date.now() + ((o.cotizacion && o.cotizacion.garantiaMeses) || 6) * 30.4 * DAY).toISOString();
      setState(o, 'cerrada');
      log(o, ME.rol === 'cliente' ? 'Recepción conforme y cierre' : 'Orden cerrada por operaciones', o.evaluacion.nota ? 'Evaluación: ' + o.evaluacion.nota + '/5' : 'Sin evaluación');
      notify(ME.rol === 'cliente' ? jefes().concat([o.tecnicoId]) : clientUsers(o.clienteId), o, 'Orden ' + o.id + ' cerrada');
      return 'Orden cerrada.' + (o.garantiaHasta ? ' Garantía hasta ' + fmtD(o.garantiaHasta) + '.' : '');
    },
    mensaje: function (o, f) {
      if (!f.texto) return 'Escriba un mensaje.';
      var interno = ME.rol !== 'cliente' && !!f.interno;
      o.mensajes.push({ user: ME.id, texto: f.texto, interno: interno, fecha: nowISO() });
      var to = ME.rol === 'cliente' ? jefes().concat([o.tecnicoId]) : interno ? jefes().concat([o.tecnicoId]) : clientUsers(o.clienteId).concat(jefes(), [o.tecnicoId]);
      notify(to, o, 'Nuevo mensaje en ' + o.id + ' de ' + ME.nombre);
      return null;
    },
    cliente: function (o, f) {
      if (!f.nombre || !f.email) return 'Complete nombre de la empresa y correo del contacto.';
      var re = rutErr(f.rut, 'del cliente'); if (re) return err(re);
      var dup = rutDuplicado(f.rut); if (dup) return err('Indique otro RUT: ya existe el cliente «' + dup.nombre + '» con el RUT ' + dup.rut + '.');
      if (!validEmail(f.email)) return 'Indique un correo válido para el contacto.';
      if (emailInUse(f.email)) return 'Indique otro correo: ya existe un usuario con ese correo.';
      var id = 'c' + Date.now();
      var dx = C.DOCS.filter(function (d) { return f['dx_' + d.k]; }).map(function (d) { return d.k; });
      DB.clientes.push({ id: id, nombre: f.nombre, rut: rutFmt(f.rut), sector: f.sector, direccion: f.direccion || '', contacto: f.contacto || '', docsExigidos: dx,
        plantas: [{ id: 'p' + Date.now(), nombre: f.planta || 'Casa matriz', direccion: f.direccion || '', comuna: f.comuna || '', supervisores: f.contacto ? [{ id: 's' + Date.now(), nombre: f.contacto, cargo: 'Contacto', email: f.email, telefono: '' }] : [] }] });
      var nu = { id: 'k' + Date.now(), nombre: f.contacto || 'Contacto', rol: 'cliente', clienteId: id, cargo: 'Contacto', email: f.email, creadoPor: ME.id, creado: nowISO() };
      DB.users.push(nu); setTemp(nu, 'creado');
      logG('Cliente creado', f.nombre + ' · RUT ' + rutFmt(f.rut) + (dx.length ? ' · Exige para facturar: ' + dx.join(', ') : ''));
      return 'Cliente creado con su usuario de acceso.';
    },
    clienteDatos: function (o, f, form) {
      var c = byId(DB.clientes, form.getAttribute('data-cid'));
      if (!c) return 'Seleccione un cliente.';
      if (!f.nombre) return 'Indique el nombre de la empresa.';
      var re = rutErr(f.rut, 'del cliente'); if (re) return err(re);
      var dup = rutDuplicado(f.rut, c.id); if (dup) return err('Indique otro RUT: ya existe el cliente «' + dup.nombre + '» con el RUT ' + dup.rut + '.');
      var nuevo = { nombre: f.nombre, rut: rutFmt(f.rut), sector: f.sector, direccion: f.direccion || '' };
      var dx = C.DOCS.filter(function (d) { return f['dx_' + d.k]; }).map(function (d) { return d.k; });
      var ch = cambios(c, nuevo, { nombre: 'Empresa', rut: 'RUT', sector: 'Sector', direccion: 'Dirección' });
      if (dx.join(',') !== (c.docsExigidos || []).join(',')) ch.push('Documentos exigidos para facturar: «' + ((c.docsExigidos || []).join(', ') || 'ninguno') + '» → «' + (dx.join(', ') || 'ninguno') + '»');
      if (!ch.length) return 'Elija algún dato para modificar: no hubo cambios.';
      Object.keys(nuevo).forEach(function (k) { c[k] = nuevo[k]; });
      // Un documento que pasa a ser exigido queda pendiente en las OT aún no facturadas
      dx.forEach(function (k) { DB.ots.forEach(function (x) { if (x.clienteId === c.id && !x.facturaId && x.docs[k] && x.docs[k].estado === 'noaplica' && (c.docsExigidos || []).indexOf(k) < 0) x.docs[k].estado = 'pendiente'; }); });
      c.docsExigidos = dx;
      logG('Cliente modificado', c.nombre + ' · ' + ch.join(' · '));
      return 'Datos del cliente guardados.';
    },
    planta: function (o, f, form) {
      var c = byId(DB.clientes, form.getAttribute('data-cid'));
      if (!c || !f.nombre) return 'Indique el nombre de la planta.';
      if ((c.plantas || []).some(function (p) { return normTxt(p.nombre) === normTxt(f.nombre); })) return 'Indique otro nombre: el cliente ya tiene una planta llamada «' + f.nombre + '».';
      c.plantas = c.plantas || [];
      c.plantas.push({ id: 'p' + Date.now(), nombre: f.nombre, direccion: f.direccion || '', comuna: f.comuna || '', supervisores: [] });
      logG('Planta agregada', c.nombre + ' · ' + f.nombre + (f.comuna ? ', ' + f.comuna : ''));
      return 'Planta agregada.';
    },
    supervisor: function (o, f, form) {
      var c = byId(DB.clientes, form.getAttribute('data-cid')), p = c && planta(c.id, f.plantaId);
      if (!p) return 'Seleccione la planta.';
      if (!f.nombre) return 'Indique el nombre del supervisor.';
      if (f.email && !validEmail(f.email)) return 'Indique un correo válido para el supervisor.';
      p.supervisores.push({ id: 's' + Date.now(), nombre: f.nombre, cargo: f.cargo || '', email: f.email || '', telefono: f.telefono || '' });
      logG('Supervisor agregado', c.nombre + ' · ' + p.nombre + ' · ' + f.nombre);
      return 'Supervisor agregado.';
    },
    // Maestro (tipos de equipo, marcas): sin duplicados; renombrar actualiza equipos y catálogo
    maestro: function (o, f) {
      var k = f.lista, T = MAESTRO_TXT[k]; if (!T) return 'Elija una lista válida.';
      var nom = (f.nombre || '').replace(/\s+/g, ' ').trim(), L = DB.maestros[k];
      if (!nom) return 'Escriba el nombre de ' + T.uno + '.';
      var it = f.id && byId(L, f.id);
      var dup = L.filter(function (x) { return x !== it && normTxt(x.nombre) === normTxt(nom); })[0];
      if (dup) return err('Indique otro nombre: «' + dup.nombre + '» ya existe en ' + T.lista.toLowerCase() + ' (se comparan sin mayúsculas, tildes ni espacios repetidos).');
      if (it) {
        if (it.nombre === nom) return 'Elija algún dato para modificar: no hubo cambios.';
        var ant = it.nombre, ne = 0, nk = 0;
        DB.equipos.forEach(function (e) { if (normTxt(e[T.campo]) === normTxt(ant)) { e[T.campo] = nom; ne++; } });
        if (k === 'tipos') DB.catalogo.forEach(function (c) { if (normTxt(c.tipoEquipo) === normTxt(ant)) { c.tipoEquipo = nom; nk++; } });
        it.nombre = nom;
        var det = ne + ' equipo(s)' + (k === 'tipos' ? ' y ' + nk + ' trabajo(s) del catálogo' : '') + ' actualizados';
        logG('Maestro modificado', T.lista + ': «' + ant + '» → «' + nom + '» · ' + det);
        UI.editMa = null;
        return 'Nombre cambiado: ' + det + '.';
      }
      L.push({ id: (k === 'tipos' ? 'mt' : 'mm') + Date.now(), nombre: nom });
      logG('Maestro: valor agregado', T.lista + ': «' + nom + '»');
      return '«' + nom + '» agregado a ' + T.lista.toLowerCase() + '.';
    },
    proveedor: function (o, f) {
      if (!f.razon) return 'Complete la razón social del proveedor.';
      var re = rutErr(f.rut, 'del proveedor'); if (re) return err(re);
      var dup = DB.proveedores.filter(function (x) { return x.id !== f.id && rutLimpio(x.rut) === rutLimpio(f.rut); })[0];
      if (dup) return err('Indique otro RUT: ya está registrado el proveedor «' + dup.razon + '» con ese RUT.');
      var dn = DB.proveedores.filter(function (x) { return x.id !== f.id && normTxt(x.razon) === normTxt(f.razon); })[0];
      if (dn) return err('Indique otra razón social: ya existe el proveedor «' + dn.razon + '».');
      if (f.email && !validEmail(f.email)) return 'Indique un correo válido para el proveedor.';
      var nuevo = { razon: f.razon.replace(/\s+/g, ' '), rut: rutFmt(f.rut), giro: f.giro || '', contacto: f.contacto || '', email: f.email || '', telefono: f.telefono || '' };
      var pv = f.id && byId(DB.proveedores, f.id);
      if (pv) {
        var ch = cambios(pv, nuevo, { razon: 'Razón social', rut: 'RUT', giro: 'Giro', contacto: 'Contacto', email: 'Correo', telefono: 'Teléfono' });
        if (!ch.length) return 'Elija algún dato para modificar: no hubo cambios.';
        Object.keys(nuevo).forEach(function (k) { pv[k] = nuevo[k]; });
        logG('Proveedor modificado', pv.razon + ' · ' + ch.join(' · '));
      } else {
        nuevo.id = 'pv' + Date.now(); DB.proveedores.push(nuevo);
        logG('Proveedor creado', nuevo.razon + ' · RUT ' + nuevo.rut);
      }
      UI.editPv = null;
      return 'Proveedor guardado.';
    },
    emisora: function (o, f) {
      if (!f.razon || !f.giro || !f.direccion) return 'Complete razón social, giro y dirección.';
      var re = rutErr(f.rut, 'de la empresa emisora'); if (re) return err(re);
      var dup = DB.emisoras.filter(function (x) { return x.id !== f.id && rutLimpio(x.rut) === rutLimpio(f.rut); })[0];
      if (dup) return err('Indique otro RUT: ya está registrada la empresa emisora «' + dup.razon + '» con ese RUT.');
      var nuevo = { razon: f.razon, rut: rutFmt(f.rut), giro: f.giro, direccion: f.direccion, comuna: f.comuna || '', telefono: f.telefono || '' };
      var em = f.id && byId(DB.emisoras, f.id);
      if (em) {
        var ch = cambios(em, nuevo, { razon: 'Razón social', rut: 'RUT', giro: 'Giro', direccion: 'Dirección', comuna: 'Comuna', telefono: 'Teléfono' });
        if (!ch.length) return 'Elija algún dato para modificar: no hubo cambios.';
        Object.keys(nuevo).forEach(function (k) { em[k] = nuevo[k]; });
        logG('Empresa emisora modificada', em.razon + ' · ' + ch.join(' · '));
      } else {
        nuevo.id = 'em' + Date.now(); DB.emisoras.push(nuevo);
        logG('Empresa emisora creada', nuevo.razon + ' · RUT ' + nuevo.rut);
      }
      UI.editEm = null;
      return 'Empresa emisora guardada.';
    },
    // Documento del cliente (SOLPED, OC, HES, TAG) de una OT: editarlo no cambia la etapa de la OT
    doc: function (o, f, form) {
      var tipo = C.DOCS.filter(function (d) { return d.k === f.doc; })[0];
      if (!tipo) return 'Seleccione el documento.';
      if (!C.DOC_EST[f.estado]) return 'Seleccione el estado del documento.';
      if (isCli() && f.estado === 'noaplica') return 'Seleccione «Pendiente» o «Recibido».';
      var exigido = (cli(o.clienteId).docsExigidos || []).indexOf(f.doc) >= 0;
      if (f.estado === 'recibido') {
        if (!f.numero) return 'Indique el número del documento.';
        var fe = fechaErr(f.fecha, 'la fecha del documento', true); if (fe) return err(fe);
      }
      if (f.estado === 'noaplica' && exigido && !f.obs) return 'Indique por qué no aplica: el cliente exige este documento para facturar.';
      if (o.facturaId && f.doc !== 'TAG') { var fa = byId(DB.facturas || [], o.facturaId); if (fa && fa.estado !== 'anulada') return 'Elija otra orden: esta ya está facturada y sus documentos quedaron en la factura.'; }
      var file = form.querySelector('[name=archivo]'), fn = file && file.files[0] ? file.files[0].name : null;
      var prev = o.docs[f.doc] || {};
      o.docs[f.doc] = { estado: f.estado, numero: f.estado === 'noaplica' ? '' : (f.numero || ''), fecha: f.estado === 'recibido' ? diaISO(f.fecha) : null, archivo: fn || (f.estado === 'noaplica' ? null : prev.archivo || null), obs: f.obs || '' };
      log(o, 'Documento del cliente actualizado', f.doc + ': ' + C.DOC_EST[prev.estado || 'pendiente'] + ' → ' + C.DOC_EST[f.estado] + (f.numero && f.estado !== 'noaplica' ? ' · N° ' + f.numero : '') + (f.estado === 'recibido' ? ' · ' + fmtD(diaISO(f.fecha)) : '') + (fn ? ' · Adjunto ' + fn : '') + (f.obs ? ' · ' + f.obs : ''));
      if (isCli()) notify(jefes(), o, cli(o.clienteId).nombre + ' registró ' + f.doc + ' en ' + o.id);
      return 'Documento actualizado.';
    },
    usuario: function (o, f) {
      if (!f.nombre || !f.email || !f.rol) return 'Complete nombre, correo y perfil.';
      if (!validEmail(f.email)) return 'Indique un correo válido.';
      if (emailInUse(f.email)) return 'Indique otro correo: ya existe un usuario con ese correo.';
      if (f.rol === 'cliente' && !f.clienteId) return 'Seleccione la empresa del cliente.';
      var pre = { jefe: 'u', tecnico: 't', cliente: 'k' }[f.rol];
      var nu = { id: pre + Date.now(), nombre: f.nombre, rol: f.rol, cargo: f.cargo || (f.rol === 'cliente' ? 'Contacto' : rolName(f.rol)), email: f.email, creadoPor: ME.id, creado: nowISO() };
      if (f.rol === 'tecnico') nu.esp = f.esp || 'General';
      if (f.rol === 'cliente') nu.clienteId = f.clienteId;
      DB.users.push(nu); setTemp(nu, 'creado');
      return 'Usuario creado.';
    },
    clave: function (o, f) {
      var forced = !!ME.cambiarClave;
      if (!forced && ME.clave !== passHash(ME, f.actual || '')) return 'Escriba correctamente su contraseña actual.';
      var n = f.nueva || '';
      if (n.length < 8 || !/[A-Za-z]/.test(n) || !/[0-9]/.test(n)) return 'Escriba una contraseña de al menos 8 caracteres, con letras y números.';
      if (n !== f.repetir) return 'Escriba la misma contraseña nueva en ambos campos.';
      if (ME.clave === passHash(ME, n)) return 'Elija una contraseña distinta de la actual.';
      ME.clave = passHash(ME, n); ME.cambiarClave = false; ME.claveFecha = nowISO();
      if (!forced) location.hash = '#/';
      return 'Contraseña actualizada.';
    }
  };

  // Formularios que solo puede enviar el jefe de operaciones (se comprueba también al guardar, no solo al mostrar)
  var ST_PLAZO = ['ejecucion', 'revision', 'despacho', 'coordinado'];
  var SOLO_JEFE = ['nc', 'factura', 'pago', 'factoring', 'anularFactura', 'plazo', 'catalogo', 'recepcionTaller', 'asignar', 'reasignar', 'rechazar', 'cotizar', 'aprobarQA', 'devolverQA', 'reaviso', 'despachar', 'cliente', 'clienteDatos', 'planta', 'supervisor', 'emisora', 'usuario', 'maestro', 'proveedor'];
  function runForm(form) {
    var name = form.getAttribute('data-form'), o = getOT(form.getAttribute('data-id'));
    var f = {};
    new FormData(form).forEach(function (v, k) { if (typeof v === 'string') f[k] = v.trim(); });
    if (name === 'foto') return addPhotos(o, form);
    // Formularios con una imagen (data-thumb): primero se reduce la imagen y luego se procesa el formulario
    var fi = form.querySelector('input[type=file][data-thumb]');
    if (fi && fi.files[0] && !form.__img) { miniatura(fi.files[0], 640, function (data) { form.__img = { nombre: fi.files[0].name, data: data }; runForm(form); }); return; }
    if (form.hasAttribute('data-id') && (!o || !canSee(o))) { toast('No tiene acceso a esta orden.'); return; }
    if (SOLO_JEFE.indexOf(name) >= 0 && ME.rol !== 'jefe') { toast('Esta acción es solo para el jefe de operaciones.'); return; }
    AVISO = null;
    var r = ACT[name](o, f, form), isError;
    form.__img = null;
    if (r && r.error) { r = r.error; isError = true; }
    else isError = typeof r === 'string' && /^(Seleccione|Indique|Describa|Complete|Agregue|Registre|Quedan|Escriba|Elija)/.test(r);
    if (isError && name === 'clave') { var ce = form.querySelector('[data-loginerr]'); if (ce) { ce.textContent = r; ce.hidden = false; return; } }
    if (isError) { toast(r); return; }
    save(); if (r || AVISO) toast([r, AVISO].filter(Boolean).join(' ')); AVISO = null; render();
  }

  // Fotos: se reducen a miniaturas para caber en el almacenamiento del navegador
  // Reduce una imagen a miniatura (data URL) para caber en el almacenamiento del navegador
  function miniatura(file, max, cb) {
    if (!/^image\//.test(file.type)) return cb(null);
    var rd = new FileReader();
    rd.onload = function () {
      var img = new Image();
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        try { cb(cv.toDataURL('image/jpeg', 0.7)); } catch (e) { cb(null); }
      };
      img.onerror = function () { cb(null); };
      img.src = rd.result;
    };
    rd.onerror = function () { cb(null); };
    rd.readAsDataURL(file);
  }
  function addPhotos(o, form) {
    var files = Array.prototype.slice.call(form.querySelector('input[type=file]').files || []);
    if (!files.length) { toast('Seleccione una o más fotos.'); return; }
    var left = files.length;
    files.forEach(function (file) {
      var done = function (data) {
        o.fotos.push({ nombre: file.name, data: data, fecha: nowISO(), user: ME.id });
        if (--left === 0) { log(o, 'Fotos agregadas', files.length + ' foto(s)'); save(); toast('Fotos agregadas.'); render(); }
      };
      miniatura(file, 240, done);
    });
  }

  // ------------------------------------------------------------ componentes
  var GEAR = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="3.5"></circle><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"></path></svg>';
  function avatar(u) { return '<span class="avatar ' + (u.rol === 'tecnico' ? 'tec' : u.rol === 'cliente' ? 'cli' : '') + '" aria-hidden="true">' + esc(initials(u.nombre)) + '</span>'; }

  function otTable(list, opt) {
    opt = opt || {};
    if (!list.length) return '<div class="empty">' + (opt.empty || 'No hay órdenes para mostrar.') + '</div>';
    var showCli = ME.rol !== 'cliente', showTec = ME.rol === 'jefe';
    var pg = paged(list, opt.pg);
    var rows = pg.rows.map(function (o) {
      var e = eq(o.equipoId), turn = myTurn(o);
      return '<tr class="click" data-href="#/ot/' + o.id + '" tabindex="0"><td class="nowrap"><strong>' + o.id + '</strong>' + (turn ? '<span class="sub turn">Requiere su acción</span>' : '') + '</td>' +
        '<td>' + eqName(e) + '<span class="sub">' + esc(svc(o.servicio)) + ' · ' + (o.modalidad === 'taller' ? 'Taller' : 'Terreno') + '</span></td>' +
        (showCli ? '<td>' + esc(cli(o.clienteId).nombre) + '<span class="sub">' + esc(tagTxt(e)) + '</span></td>' : '<td>' + esc(tagTxt(e)) + '<span class="sub">' + esc(e.ubicacion) + '</span></td>') +
        '<td>' + badge(o.estado) + resBadge(o) + (o.estado === 'ejecucion' && !isCli() ? '<span class="sub">Avance ' + o.avance + '%</span>' : '') + '</td>' +
        (showTec ? '<td>' + (o.tecnicoId ? esc(user(o.tecnicoId).nombre) : '<span class="muted">Sin asignar</span>') + '</td>' : '') +
        '<td>' + prio(o.prioridad) + '</td><td>' + slaHtml(o) + '</td><td class="nowrap muted small">' + rel(new Date(lastUpd(o)).toISOString()) + '</td></tr>';
    }).join('');
    return '<div class="table-wrap"><table><thead><tr><th>Orden</th><th>Equipo y servicio</th><th>' + (showCli ? 'Cliente' : 'TAG') + '</th><th>Estado</th>' + (showTec ? '<th>Técnico</th>' : '') + '<th>Prioridad</th><th>Plazo</th><th>Actualizada</th></tr></thead><tbody>' + rows + '</tbody></table></div>' + pg.nav;
  }

  function kpi(v, l, cls) { return '<div class="kpi ' + (cls || '') + '"><b>' + v + '</b><span>' + l + '</span></div>'; }

  // ------------------------------------------------------------ vistas
  var PERFILES = [['jefe', 'Jefe de operaciones', 'Administra órdenes, presupuestos y calidad'], ['tecnico', 'Técnico', 'Registra diagnóstico, avance y mediciones'], ['cliente', 'Cliente', 'Solicita trabajos y sigue su avance']];
  // Usuarios del perfil elegido en la página de inicio
  function loginUserList(rol) {
    var us = DB.users.filter(function (u) { return u.rol === rol; });
    if (!us.length) return '<p class="muted small">No hay usuarios con este perfil.</p>';
    return us.map(function (u) {
      return '<button type="button" data-pickuser="' + u.id + '" aria-pressed="false">' + avatar(u) + '<span><strong>' + esc(u.nombre) + '</strong><br><span class="small muted">' + esc(u.rol === 'cliente' ? cli(u.clienteId).nombre : u.cargo) + '</span></span></button>';
    }).join('');
  }
  function setLoginPerfil(f, rol) {
    UI.perfil = rol;
    var r = f.querySelector('input[name=perfil][value=' + rol + ']'); if (r) r.checked = true;
    f.querySelector('[data-userlist]').innerHTML = loginUserList(rol);
    f.querySelector('[data-loginstep]').hidden = false;
    f.querySelector('[data-loginhint]').hidden = true;
    f.querySelector('[data-loginerr]').hidden = true;
    var cur = DB.users.filter(function (u) { return String(u.email).toLowerCase() === f.email.value.trim().toLowerCase(); })[0];
    if (cur && cur.rol !== rol) { f.email.value = ''; f.pass.value = ''; }
    if (cur && cur.rol === rol) markPicked(f, cur.id);
  }
  function markPicked(f, uid) {
    Array.prototype.forEach.call(f.querySelectorAll('[data-pickuser]'), function (b) { var on = b.getAttribute('data-pickuser') === uid; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  }
  function viewLogin() {
    var sel = UI.perfil || '';
    var perfiles = PERFILES.map(function (p) {
      return '<label><input type="radio" name="perfil" value="' + p[0] + '"' + (p[0] === sel ? ' checked' : '') + '><span><strong>' + p[1] + '</strong><br><span class="hint">' + p[2] + '</span></span></label>';
    }).join('');
    return '<div class="login"><aside class="login-side"><div class="stack" style="gap:28px">' +
      '<a class="brand" style="padding:0"><span class="brand-mark">' + GEAR + '</span><span><b>SERTEACOM</b><small>Trazabilidad de trabajos</small></span></a>' +
      '<h1>Cada trabajo, de la solicitud al despacho, en un solo lugar.</h1>' +
      '<p>Los clientes solicitan y siguen sus trabajos; operaciones asigna, presupuesta y controla la calidad; los técnicos registran todo lo que hacen.</p>' +
      '<ol class="flow"><li><b>01</b>El cliente crea la solicitud con los datos del equipo.</li><li><b>02</b>El jefe de operaciones la acepta y asigna un técnico.</li><li><b>03</b>El técnico recibe el equipo y registra el diagnóstico.</li><li><b>04</b>Operaciones envía el presupuesto y el cliente lo aprueba.</li><li><b>05</b>El técnico ejecuta y registra avance, mediciones, repuestos, horas y fotos.</li><li><b>06</b>Operaciones hace el control de calidad y avisa al cliente.</li><li><b>07</b>Se coordina la entrega, se despacha y el cliente confirma la recepción.</li></ol>' +
      '<div class="demo-notice" role="note"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 8v5M12 16.5v.5"></path></svg><div><strong>Maqueta funcional</strong><p>Este sitio es una demostración de la propuesta de sistema de órdenes de trabajo para Serteacom. No es el sistema en producción.</p></div></div>' +
      '<a class="manual-link" href="manual/Manual_de_uso_Serteacom_OT.pdf" target="_blank" rel="noopener"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><path d="M14 3v6h6M12 12v6M9 15l3 3 3-3"></path></svg><span><strong>Manual de uso (PDF)</strong><small>Guía detallada para cada perfil</small></span></a>' +
      '</div><p class="small">Los datos se guardan solo en este navegador. Todas las empresas y personas son ficticias.</p></aside>' +
      '<main class="login-main"><div class="login-card"><div><h2 style="font-size:26px">Iniciar sesión</h2><p class="muted">Seleccione su perfil e ingrese sus credenciales.</p></div>' +
      '<form class="form" data-loginform novalidate>' +
      '<fieldset><legend>Perfil</legend><div class="radio-cards">' + perfiles + '</div></fieldset>' +
      '<p class="muted small" data-loginhint' + (sel ? ' hidden' : '') + '>Seleccione su perfil para ver los usuarios e ingresar.</p>' +
      '<div class="form" data-loginstep' + (sel ? '' : ' hidden') + '>' +
      '<fieldset><legend>Usuario</legend><div class="user-pick" data-userlist>' + (sel ? loginUserList(sel) : '') + '</div></fieldset>' +
      '<label class="f">Correo electrónico<input type="email" name="email" autocomplete="username" required placeholder="nombre@empresa.cl"></label>' +
      '<label class="f">Contraseña<span class="pass-wrap"><input type="password" name="pass" autocomplete="current-password" required><button type="button" class="btn btn-g btn-sm" data-act="showpass" aria-label="Mostrar contraseña">Mostrar</button></span></label>' +
      '<div class="note bad" data-loginerr role="alert" hidden></div>' +
      '<button type="submit" class="btn btn-p btn-block">Ingresar</button></div></form>' +
      '<div><button type="button" class="btn btn-g btn-sm" data-act="reset">Restablecer datos de demostración</button></div></div></main></div>';
  }

  function doLogin(f) {
    var err = f.querySelector('[data-loginerr]');
    function fail(m) { err.textContent = m; err.hidden = false; }
    if (Date.now() < LOGIN.until) return fail('Demasiados intentos fallidos. Espere ' + Math.ceil((LOGIN.until - Date.now()) / 1000) + ' segundos.');
    var perfil = (f.querySelector('input[name=perfil]:checked') || {}).value;
    var email = f.email.value.trim().toLowerCase(), pass = f.pass.value;
    if (!perfil) return fail('Seleccione su perfil.');
    if (!email || !pass) return fail('Ingrese su correo y su contraseña.');
    var u = DB.users.filter(function (x) { return String(x.email).toLowerCase() === email; })[0];
    if (!u || u.clave !== passHash(u, pass)) {
      LOGIN.fails++;
      if (LOGIN.fails >= 5) { LOGIN.fails = 0; LOGIN.until = Date.now() + 30000; return fail('Demasiados intentos fallidos. Espere 30 segundos.'); }
      f.pass.value = ''; f.pass.focus();
      return fail('Correo o contraseña incorrectos.');
    }
    if (u.rol !== perfil) {
      var nombre = PERFILES.filter(function (p) { return p[0] === perfil; })[0][1];
      return fail('Esta cuenta no tiene el perfil «' + nombre + '». Seleccione el perfil que le corresponde.');
    }
    LOGIN.fails = 0; UI.perfil = perfil;
    setMe(u.id); location.hash = UI.volver || '#/'; UI.volver = null; render(); toast('Bienvenido(a), ' + u.nombre + '.');
  }

  function navItems() {
    var mine = visibleOTs(), act = mine.filter(active).length, turn = mine.filter(myTurn).length;
    if (ME.rol === 'jefe') return [['Operación'], ['#/', 'Panel', turn], ['#/tablero', 'Tablero'], ['#/ordenes', 'Órdenes de trabajo', act], ['#/nueva', 'Nueva orden'], ['#/recepcion', 'Recepción en taller'], ['#/documentos', 'Documentos pendientes', docsPend().length], ['#/nc', 'No conformidades', ncAbiertas().filter(ncVencida).length],
      ['Comercial'], ['#/facturas', 'Facturas'], ['#/cobranza', 'Cuentas por cobrar', porCobrar().filter(function (fa) { return diasVencida(fa) > 0; }).length], ['#/catalogo', 'Catálogo de trabajos'], ['#/informe-mensual', 'Informe mensual'],
      ['Gestión'], ['#/equipos', 'Equipos'], ['#/clientes', 'Clientes'], ['#/emisoras', 'Empresas emisoras'], ['#/maestros', 'Maestros'], ['#/tecnicos', 'Técnicos'], ['#/usuarios', 'Usuarios y accesos'], ['#/bitacora', 'Bitácora'], ['Cuenta'], ['#/clave', 'Cambiar contraseña']];
    if (ME.rol === 'tecnico') return [['Mi trabajo'], ['#/', 'Mis trabajos', turn], ['#/ordenes', 'Todas mis órdenes', act], ['#/equipos', 'Historial de equipos'], ['Cuenta'], ['#/clave', 'Cambiar contraseña']];
    return [['Mi cuenta'], ['#/', 'Inicio', turn], ['#/ordenes', 'Mis solicitudes', act], ['#/nueva', 'Nueva solicitud'], ['#/equipos', 'Mis equipos'], ['#/facturas', 'Mis facturas'], ['Cuenta'], ['#/clave', 'Cambiar contraseña']];
  }

  function layout(inner) {
    var route = location.hash.replace(/^#/, '') || '/';
    var unread = DB.notifs.filter(function (n) { return n.to === ME.id && !n.leida && !(isCli() && /^Avance de/.test(n.texto)); });
    var nav = navItems().map(function (n) {
      if (n.length === 1) return '<div class="nav-sec">' + n[0] + '</div>';
      var on = (n[0] === '#/' && route === '/') || (n[0] !== '#/' && route.indexOf(n[0].slice(1)) === 0);
      return '<a href="' + n[0] + '" class="' + (on ? 'on' : '') + '"' + (on ? ' aria-current="page"' : '') + '><span>' + n[1] + '</span>' + (n[2] ? '<span class="count">' + n[2] + '</span>' : '') + '</a>';
    }).join('');
    var notif = UI.notif ? '<div class="drop" role="dialog" aria-label="Notificaciones"><div class="panel-head" style="padding:12px 16px;margin:0;border-bottom:1px solid var(--line)"><strong>Notificaciones</strong><button class="btn btn-g btn-sm" data-act="readall">Marcar todas como leídas</button></div>' +
      (DB.notifs.filter(function (n) { return n.to === ME.id && !(isCli() && /^Avance de/.test(n.texto)); }).sort(function (a, b) { return b.fecha < a.fecha ? -1 : 1; }).slice(0, 12).map(function (n) {
        return '<a class="item ' + (n.leida ? '' : 'unread') + '" href="' + (n.otId ? '#/ot/' + n.otId : '#/') + '" data-notif="' + n.id + '"><strong>' + esc(n.texto) + '</strong><br><span class="muted small">' + (n.otId || '') + ' · ' + rel(n.fecha) + '</span></a>';
      }).join('') || '<div class="empty">Sin notificaciones.</div>') + '</div>' : '';
    return '<div class="layout"><aside class="sidebar"><a href="#/" class="brand"><span class="brand-mark">' + GEAR + '</span><span><b>SERTEACOM</b><small>Trazabilidad OT</small></span></a>' +
      '<nav class="nav" aria-label="Principal">' + nav + '</nav><div class="side-foot">Maqueta funcional · datos ficticios<br><a href="#" data-act="reset" style="color:var(--on-dark)">Restablecer datos</a></div></aside>' +
      '<div class="main"><div class="demo-strip">Maqueta de demostración: los datos se guardan solo en este navegador.</div>' +
      '<header class="topbar"><form class="search" data-search role="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path></svg><label class="sr" for="q">Buscar</label><input id="q" name="q" placeholder="Buscar por N° de orden, equipo, serie o TAG" value="' + esc(UI.f.q) + '"></form>' +
      '<div class="top-right"><button class="icon-btn" data-act="notif" aria-label="Notificaciones (' + unread.length + ' sin leer)" aria-expanded="' + UI.notif + '"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"></path><path d="M10 20a2 2 0 0 0 4 0"></path></svg>' + (unread.length ? '<span class="dot">' + unread.length + '</span>' : '') + '</button>' +
      '<button class="user-chip" data-act="logout" title="Cerrar sesión">' + avatar(ME) + '<span><strong>' + esc(ME.nombre) + '</strong><br><span class="muted">' + esc(ME.rol === 'cliente' ? cli(ME.clienteId).nombre : rolName(ME.rol)) + ' · Cerrar sesión</span></span></button></div>' + notif + '</header>' +
      '<div class="content" id="main" tabindex="-1">' + inner + '</div></div></div>';
  }

  function head(title, sub, right) {
    return '<div class="page-head"><div><h1>' + title + '</h1>' + (sub ? '<p class="muted">' + sub + '</p>' : '') + '</div>' + (right ? '<div class="row">' + right + '</div>' : '') + '</div>';
  }

  // ---------- Panel
  // Indicadores de no conformidades del panel del jefe
  function panelCalidad() {
    var ab = ncAbiertas(), ve = ab.filter(ncVencida);
    return '<div class="grid" style="--min:180px;margin-bottom:18px"><a class="kpi or" href="#/nc" style="text-decoration:none"><b>' + ab.length + '</b><span>No conformidades abiertas</span></a><a class="kpi ' + (ve.length ? 'bad' : 'ok') + '" href="#/nc" data-ncvenc style="text-decoration:none"><b>' + ve.length + '</b><span>No conformidades vencidas</span></a></div>';
  }
  // Indicadores de cobranza del panel del jefe
  function panelCobranza() {
    var pc = porCobrar(), venc = pc.filter(function (fa) { return diasVencida(fa) > 0; }), prox = pc.filter(function (fa) { var d = diasVencida(fa); return d <= 0 && d >= -10; }).sort(function (a, b) { return a.vence < b.vence ? -1 : 1; });
    var sinFac = facturables();
    return '<div class="grid" style="--min:180px;margin-bottom:18px">' + kpi(money(sumaSaldo(pc)), 'Monto por cobrar') + kpi(money(sumaSaldo(venc)), 'Monto vencido · ' + venc.length + ' factura(s)', venc.length ? 'bad' : 'ok') +
      kpi(prox.length, 'Facturas que vencen en los próximos 10 días', 'or') + kpi(sinFac.length, 'Órdenes entregadas sin facturar', sinFac.length ? 'or' : 'ok') + '</div>' +
      (prox.length ? '<section class="panel" style="margin-bottom:18px"><div class="panel-head"><h2>Facturas que vencen en los próximos 10 días</h2><a href="#/cobranza" class="small">Cuentas por cobrar →</a></div><div class="table-wrap"><table><thead><tr><th>N°</th><th>Cliente</th><th>Empresa emisora</th><th>Vencimiento</th><th style="text-align:right">Saldo</th></tr></thead><tbody>' + prox.map(function (fa) {
        return '<tr class="click" data-href="#/factura/' + fa.id + '" tabindex="0"><td><strong>' + fa.numero + '</strong></td><td>' + esc(cli(fa.clienteId).nombre) + '</td><td>' + esc(emisora(fa.emisoraId).razon) + '</td><td>' + venceTxt(fa) + '</td><td style="text-align:right">' + money(saldo(fa)) + '</td></tr>';
      }).join('') + '</tbody></table></div></section>' : '') +
      (sinFac.length ? '<section class="panel" style="margin-bottom:18px"><div class="panel-head"><h2>Órdenes entregadas sin facturar (' + sinFac.length + ')</h2><a href="#/facturar" class="small">Nueva factura →</a></div>' + otTable(sinFac) + '</section>' : '');
  }

  function viewHome() {
    var list = visibleOTs(), act = list.filter(active), turn = list.filter(myTurn);
    if (ME.rol === 'jefe') {
      var closed = DB.ots.filter(function (o) { return o.estado === 'cerrada'; });
      var cycle = closed.length ? closed.reduce(function (a, o) { return a + (new Date(o.fechas.cerrada) - new Date(o.creada)) / DAY; }, 0) / closed.length : 0;
      var withSla = DB.ots.filter(function (o) { return o.plazoCompromiso && (o.fechas.entregada || o.fechas.despacho); });
      var okSla = withSla.filter(function (o) { return sla(o).c === 'sla-ok'; }).length;
      var risk = act.filter(function (o) { var s = sla(o).c; return s === 'sla-bad' || s === 'sla-warn'; });
      var tecs = DB.users.filter(function (u) { return u.rol === 'tecnico'; });
      var maxL = Math.max.apply(null, tecs.map(function (t) { return act.filter(function (o) { return o.tecnicoId === t.id; }).length; }).concat([1]));
      var byState = C.FLOW.slice(0, 10).map(function (s) { return [s, DB.ots.filter(function (o) { return o.estado === s; }).length]; });
      var maxS = Math.max.apply(null, byState.map(function (x) { return x[1]; }).concat([1]));
      return head('Panel de operaciones', 'Hola, ' + esc(ME.nombre.split(' ')[0]) + '. Esto es lo que necesita su atención hoy.', '<a class="btn btn-p" href="#/nueva">Nueva orden</a><a class="btn btn-o" href="#/tablero">Ver tablero</a>') +
        '<div class="grid" style="--min:180px;margin-bottom:18px">' + kpi(act.length, 'Órdenes activas') + kpi(list.filter(function (o) { return o.estado === 'solicitada'; }).length, 'Solicitudes nuevas sin asignar', 'or') +
        kpi(risk.length, 'Órdenes en riesgo de plazo', risk.length ? 'bad' : 'ok') + kpi(cycle ? cycle.toFixed(1) + ' d' : '—', 'Tiempo promedio de ciclo (cerradas)') +
        kpi(withSla.length ? Math.round(okSla * 100 / withSla.length) + '%' : '—', 'Cumplimiento de plazo', 'ok') + '</div>' +
        panelCobranza() + panelCalidad() +
        '<section class="panel" style="margin-bottom:18px"><div class="panel-head"><h2>Requieren su acción (' + turn.length + ')</h2></div>' + otTable(turn, { empty: 'Nada pendiente. Buen trabajo.' }) + '</section>' +
        '<section class="panel" style="margin-bottom:18px"><div class="panel-head"><h2>Órdenes en riesgo de plazo</h2></div>' + otTable(risk, { empty: 'Ninguna orden en riesgo.' }) + '</section>' +
        '<div class="grid" style="--min:340px"><section class="panel"><h2 style="margin-bottom:14px">Carga por técnico</h2><div class="stack" style="gap:10px">' + tecs.map(function (t) {
          var n = act.filter(function (o) { return o.tecnicoId === t.id; }).length;
          return '<div class="bar"><span class="lbl">' + esc(t.nombre) + '</span><span class="track"><span style="width:' + (n * 100 / maxL) + '%"></span></span><span class="v">' + n + '</span></div>';
        }).join('') + '</div></section>' +
        '<section class="panel"><h2 style="margin-bottom:14px">Órdenes por estado</h2><div class="stack" style="gap:8px">' + byState.map(function (x) {
          return '<div class="bar"><span class="lbl small">' + C.ST[x[0]].l + '</span><span class="track"><span style="width:' + (x[1] * 100 / maxS) + '%;background:var(--gold)"></span></span><span class="v">' + x[1] + '</span></div>';
        }).join('') + '</div></section></div>';
    }
    if (ME.rol === 'tecnico') {
      var hrs = 0; DB.ots.forEach(function (o) { o.horas.forEach(function (h) { if (h.tecId === ME.id && Date.now() - new Date(h.fecha) < 7 * DAY) hrs += h.horas; }); });
      return head('Mis trabajos', 'Hola, ' + esc(ME.nombre.split(' ')[0]) + '. Estas son las órdenes que tiene asignadas.') +
        '<div class="grid" style="--min:180px;margin-bottom:18px">' + kpi(act.length, 'Órdenes asignadas activas') + kpi(turn.length, 'Requieren su acción', 'or') +
        kpi(act.filter(function (o) { return o.estado === 'ejecucion'; }).length, 'En ejecución') + kpi(act.filter(function (o) { var s = sla(o).c; return s === 'sla-bad' || s === 'sla-warn'; }).length, 'Por vencer o vencidas', 'bad') + kpi(hrs + ' h', 'Horas registradas (7 días)') + '</div>' +
        '<section class="panel" style="margin-bottom:18px"><div class="panel-head"><h2>Requieren su acción</h2></div>' + otTable(turn, { empty: 'No tiene tareas pendientes.' }) + '</section>' +
        '<section class="panel"><div class="panel-head"><h2>Esperando a otros</h2></div>' + otTable(act.filter(function (o) { return !myTurn(o); })) + '</section>';
    }
    return head('Hola, ' + esc(ME.nombre.split(' ')[0]), esc(cli(ME.clienteId).nombre) + ' · Siga el estado de sus trabajos con Serteacom.', '<a class="btn btn-p" href="#/nueva">Nueva solicitud</a>') +
      '<div class="grid" style="--min:180px;margin-bottom:18px">' + kpi(act.length, 'Trabajos en curso') + kpi(list.filter(function (o) { return o.estado === 'aprobacion'; }).length, 'Presupuestos por aprobar', 'or') +
      kpi(list.filter(function (o) { return o.estado === 'despacho'; }).length, 'Entregas por coordinar', 'ok') + kpi(list.filter(function (o) { return o.estado === 'cerrada'; }).length, 'Trabajos cerrados') + '</div>' +
      (turn.length ? '<section class="panel" style="margin-bottom:18px;border-color:var(--gold)"><div class="panel-head"><h2>Requieren su respuesta</h2></div>' + otTable(turn) + '</section>' : '') +
      '<section class="panel"><div class="panel-head"><h2>Sus trabajos en curso</h2><a href="#/ordenes" class="small">Ver historial completo →</a></div>' + otTable(act, { empty: 'No tiene trabajos en curso. <a href="#/nueva">Crear una solicitud</a>.' }) + '</section>';
  }

  // ---------- Listado
  function filtered() {
    var q = UI.f.q.toLowerCase();
    return visibleOTs().filter(function (o) {
      if (UI.f.estado === 'activas' && !active(o)) return false;
      if (UI.f.estado && UI.f.estado.indexOf('g:') === 0) { var g = CLI_FLOW.filter(function (x) { return 'g:' + x.k === UI.f.estado; })[0]; if (!g || g.st.indexOf(o.estado) < 0) return false; }
      else if (UI.f.estado && UI.f.estado !== 'activas' && o.estado !== UI.f.estado) return false;
      if (UI.f.cliente && o.clienteId !== UI.f.cliente) return false;
      if (UI.f.tecnico && o.tecnicoId !== UI.f.tecnico) return false;
      if (UI.f.prioridad && o.prioridad !== UI.f.prioridad) return false;
      if (q) { var e = eq(o.equipoId); if ((o.id + ' ' + e.tipo + ' ' + e.marca + ' ' + e.modelo + ' ' + e.serie + ' ' + e.tag + ' ' + (e.tagInterno || '') + ' ' + (o.recepcion ? o.recepcion.guia : '') + ' ' + cli(o.clienteId).nombre + ' ' + svc(o.servicio) + ' ' + docNum(o, 'OC') + ' ' + docNum(o, 'HES') + ' ' + docNum(o, 'SOLPED')).toLowerCase().indexOf(q) < 0) return false; }
      return true;
    });
  }
  // Jefe: órdenes separadas entre sin asignar y asignadas
  function listByAssign(list) {
    var sin = list.filter(function (o) { return !o.tecnicoId; }), con = list.filter(function (o) { return !!o.tecnicoId; });
    return '<div class="stack" style="gap:22px"><section class="assign-box sin"><div class="panel-head" style="margin-bottom:8px"><h2>Sin asignar <span class="count-pill">' + sin.length + '</span></h2></div>' + otTable(sin, { empty: 'No hay órdenes sin asignar.' }) + '</section>' +
      '<section class="assign-box con"><div class="panel-head" style="margin-bottom:8px"><h2>Asignadas <span class="count-pill">' + con.length + '</span></h2></div>' + otTable(con, { empty: 'No hay órdenes asignadas.' }) + '</section></div>';
  }
  function viewList() {
    var list = filtered();
    var sel = function (name, opts, val, label) { return '<label class="sr" for="f-' + name + '">' + label + '</label><select id="f-' + name + '" data-filter="' + name + '">' + opts.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === val ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>'; };
    var states = [['', 'Todos los estados'], ['activas', 'Solo activas']].concat(isCli() ? CLI_FLOW.map(function (g) { return ['g:' + g.k, g.l]; }).concat([['rechazada', 'Rechazada'], ['cancelada', 'Cancelada']]) : C.FLOW.concat(['rechazada', 'cancelada']).map(function (s) { return [s, C.ST[s].l]; }));
    var title = ME.rol === 'cliente' ? 'Mis solicitudes' : ME.rol === 'tecnico' ? 'Todas mis órdenes' : 'Órdenes de trabajo';
    return head(title, list.length + ' orden(es)' + (UI.f.q ? ' que coinciden con «' + esc(UI.f.q) + '»' : ''), (ME.rol !== 'tecnico' ? '<a class="btn btn-p" href="#/nueva">' + (ME.rol === 'cliente' ? 'Nueva solicitud' : 'Nueva orden') + '</a>' : '') + '<button class="btn btn-o" data-act="csv">Exportar CSV</button>') +
      '<section class="panel"><div class="filters">' + sel('estado', states, UI.f.estado, 'Estado') +
      (ME.rol === 'jefe' ? sel('cliente', [['', 'Todos los clientes']].concat(DB.clientes.map(function (c) { return [c.id, c.nombre]; })), UI.f.cliente, 'Cliente') +
        sel('tecnico', [['', 'Todos los técnicos']].concat(DB.users.filter(function (u) { return u.rol === 'tecnico'; }).map(function (u) { return [u.id, u.nombre]; })), UI.f.tecnico, 'Técnico') : '') +
      sel('prioridad', [['', 'Todas las criticidades']].concat(C.CRIT.map(function (c) { return [c.k, c.t]; })), UI.f.prioridad || '', 'Criticidad') +
      (UI.f.estado || UI.f.cliente || UI.f.tecnico || UI.f.prioridad || UI.f.q ? '<button class="btn btn-g btn-sm" data-act="clearf">Limpiar filtros</button>' : '') + '</div>' + (ME.rol === 'jefe' ? listByAssign(list) : otTable(list)) + '</section>';
  }

  // ---------- Tablero (jefe)
  function boardCard(o) {
    var e = eq(o.equipoId);
    return '<a class="card" href="#/ot/' + o.id + '"><span class="top"><span>' + o.id + '</span>' + prio(o.prioridad) + '</span><span>' + eqName(e) + '</span><span class="muted small">' + esc(cli(o.clienteId).nombre) + '</span>' +
      '<span class="row" style="justify-content:space-between">' + badge(o.estado) + '</span><span class="row" style="justify-content:space-between"><span class="small muted">' + (o.tecnicoId ? esc(user(o.tecnicoId).nombre) : 'Sin asignar') + '</span>' + slaHtml(o) + '</span>' +
      (o.estado === 'ejecucion' ? '<span class="progress" aria-label="Avance ' + o.avance + '%"><span style="width:' + o.avance + '%"></span></span>' : '') + (myTurn(o) ? '<span class="turn">Requiere su acción</span>' : '') + '</a>';
  }
  function viewBoard() {
    var cols = [['Asignadas y diagnóstico', ['asignada', 'diagnostico'], 'diag'], ['Presupuesto', ['cotizacion', 'aprobacion'], 'cot'], ['En ejecución', ['ejecucion'], 'eje'], ['Control de calidad', ['revision'], 'qa'], ['Entrega', ['despacho', 'coordinado', 'entregada'], 'ent'], ['Cerradas (30 días)', ['cerrada'], 'cer']];
    var sin = DB.ots.filter(function (o) { return !o.tecnicoId && active(o); });
    var con = DB.ots.filter(function (o) { return !!o.tecnicoId && (o.estado !== 'cerrada' || Date.now() - new Date(o.fechas.cerrada) < 30 * DAY); });
    return head('Tablero de órdenes', 'Vista por etapa del proceso. Haga clic en una tarjeta para ver el detalle y actuar.') +
      '<div class="stack" style="gap:22px"><section class="assign-box sin"><div class="panel-head" style="margin-bottom:10px"><h2>Sin asignar <span class="count-pill">' + sin.length + '</span></h2><span class="small muted">Nuevas solicitudes que esperan un técnico</span></div>' +
      (sin.length ? '<div class="card-grid">' + sin.map(boardCard).join('') + '</div>' : '<div class="empty">No hay órdenes sin asignar.</div>') + '</section>' +
      '<section class="assign-box con"><div class="panel-head" style="margin-bottom:10px"><h2>Asignadas <span class="count-pill">' + con.length + '</span></h2></div><div class="board">' + cols.map(function (c) {
        var items = con.filter(function (o) { return c[1].indexOf(o.estado) >= 0; });
        return '<section class="col col-' + c[2] + '"><h3><span>' + c[0] + '</span><span class="col-n">' + items.length + '</span></h3>' + items.map(boardCard).join('') + '</section>';
      }).join('') + '</div></section></div>';
  }

  // ---------- Nueva solicitud
  // Cliente → planta → supervisor (listas dependientes) y, para el jefe, empresa emisora
  function clientePlantaFields() {
    var jefe = ME.rol === 'jefe', cls = jefe ? DB.clientes : [cli(ME.clienteId)];
    var plOpts = '', supOpts = '';
    cls.forEach(function (c) {
      (c.plantas || []).forEach(function (p) {
        var solo = !jefe && c.plantas.length === 1;
        plOpts += '<option value="' + p.id + '" data-cli="' + c.id + '"' + (jefe ? ' hidden' : '') + (solo ? ' selected' : '') + '>' + esc(p.nombre) + (p.comuna ? ' · ' + esc(p.comuna) : '') + '</option>';
        (p.supervisores || []).forEach(function (s) { supOpts += '<option value="' + s.id + '" data-planta="' + p.id + '"' + (solo ? '' : ' hidden') + '>' + esc(s.nombre) + (s.cargo ? ' · ' + esc(s.cargo) : '') + '</option>'; });
      });
    });
    return '<fieldset><legend>' + (jefe ? 'Cliente, planta y empresa emisora' : 'Planta') + '</legend><div class="fgrid">' +
      (jefe ? '<label class="f"><span>Cliente <span class="req">*</span></span><select name="clienteId" required data-pickclient><option value="">Seleccione…</option>' + DB.clientes.map(function (c) { return '<option value="' + c.id + '">' + esc(c.nombre) + '</option>'; }).join('') + '</select></label>' +
        '<label class="f"><span>Empresa emisora <span class="req">*</span></span><select name="emisoraId" required>' + DB.emisoras.map(function (e) { return '<option value="' + e.id + '">' + esc(e.razon) + '</option>'; }).join('') + '</select></label>' : '') +
      '<label class="f"><span>Planta <span class="req">*</span></span><select name="plantaId" required data-pickplanta><option value="">Seleccione…</option>' + plOpts + '</select></label>' +
      '<label class="f"><span>Supervisor de la planta <span class="req">*</span></span><select name="supervisorId" data-picksup><option value="">Seleccione la planta primero…</option>' + supOpts + '</select></label></div></fieldset>';
  }
  function viewNew() {
    if (ME.rol === 'tecnico') return '<div class="empty">Los técnicos no crean solicitudes.</div>';
    var eqs = DB.equipos.filter(function (e) { return ME.rol === 'jefe' || e.clienteId === ME.clienteId; });
    var tomorrow = ymd(new Date(Date.now() + 10 * DAY));
    return head(ME.rol === 'cliente' ? 'Nueva solicitud de trabajo' : 'Nueva orden de trabajo', ME.rol === 'cliente' ? 'Mientras más datos del equipo nos entregue, más rápido podremos responder.' : 'Registre una solicitud recibida por teléfono o correo.') +
      '<form class="form panel" data-form="nueva" style="max-width:980px">' + clientePlantaFields() +
      '<fieldset><legend>Servicio</legend><div class="fgrid"><label class="f"><span>Servicio requerido <span class="req">*</span></span><select name="servicio" required><option value="">Seleccione…</option>' + C.SERVICIOS.map(function (s) { return '<option value="' + s.k + '">' + s.t + '</option>'; }).join('') + '</select></label>' +
      '<label class="f">Criticidad<select name="prioridad">' + critOpts() + '</select></label>' +
      '<label class="f">Fecha requerida' + fDate('fechaReq', tomorrow) + '</label>' +
      '<div class="full"><span class="f" style="font-size:13.5px;font-weight:600;display:block;margin-bottom:6px">Modalidad</span><div class="radio-cards"><label><input type="radio" name="modalidad" value="taller" checked><span><strong>En taller Serteacom</strong><br><span class="hint">Enviamos o retiramos el equipo.</span></span></label><label><input type="radio" name="modalidad" value="terreno"><span><strong>En terreno</strong><br><span class="hint">El trabajo se hace en nuestras instalaciones.</span></span></label></div></div></div></fieldset>' +
      '<fieldset><legend>Equipo</legend><div class="fgrid"><label class="f full"><span>Equipo <span class="req">*</span></span><select name="equipoId" required data-pickeq><option value="">Seleccione…</option>' + eqs.map(function (e) { return '<option value="' + e.id + '" data-cli="' + e.clienteId + '" data-planta="' + (e.plantaId || '') + '">' + eqName(e) + ' · Serie ' + esc(e.serie) + ' · TAG ' + esc(e.tag) + '</option>'; }).join('') + '<option value="nuevo">+ Registrar un equipo nuevo</option></select></label></div>' +
      '<div class="fgrid" data-neweq hidden style="margin-top:14px"><label class="f"><span>Tipo de equipo <span class="req">*</span></span>' + selMaestro('eTipo', 'tipos', '', 'Seleccione…') + '</label>' +
      '<label class="f">Marca' + selMaestro('eMarca', 'marcas', '', 'Sin indicar') + '</label><label class="f">Modelo<input name="eModelo"></label><label class="f">N° de serie<input name="eSerie"></label><label class="f">Potencia<input name="ePot" placeholder="Ej.: 45 kW"></label><label class="f">Tensión<input name="eTen" placeholder="Ej.: 380 V"></label><label class="f">TAG o código interno<input name="eTag"></label><label class="f">Ubicación<input name="eUbi" placeholder="Planta, estación, faena"></label></div></fieldset>' + garantiaFields() +
      '<fieldset><legend>Detalle</legend><div class="fgrid"><label class="f full"><span>Descripción de la falla o del trabajo <span class="req">*</span></span><textarea name="falla" required placeholder="¿Qué síntomas presenta? ¿Desde cuándo? ¿Hubo algún evento (inundación, sobrecarga)?"></textarea></label>' +
      '<label class="f">N° de orden de compra (si ya la tiene)<input name="oc"></label><label class="f">Fotos o documentos<input type="file" name="adj" multiple accept="image/*,.pdf"><span class="hint">Fotos del equipo y de la placa.</span></label></div></fieldset>' +
      '<div class="row"><button class="btn btn-p" type="submit">Enviar solicitud</button><a class="btn btn-g" href="#/">Cancelar</a></div></form>';
  }

  // ---------- Detalle de OT
  function stepper(o) {
    if (o.estado === 'rechazada' || o.estado === 'cancelada') return '<div class="note bad">Esta orden fue ' + C.ST[o.estado].l.toLowerCase() + ' el ' + fmtD(o.fechas[o.estado]) + '.</div>';
    if (isCli()) {
      var ci = cliStage(o.estado);
      return '<div class="stepper" aria-label="Etapas de su solicitud">' + CLI_FLOW.map(function (g, k) {
        var f = o.fechas[g.st[0]] || o.fechas[g.st[1]];
        var cls = o.resultado && !f && k < ci ? 'skip' : k < ci || o.estado === 'cerrada' ? 'done' : k === ci ? 'now' : '';
        return '<div class="step ' + cls + '"' + (k === ci ? ' aria-current="step"' : '') + '><span class="c">' + (cls === 'skip' ? '–' : cls === 'done' ? '✓' : k + 1) + '</span><span>' + g.short + '<small>' + (cls === 'skip' ? 'Omitida' : f && k <= ci ? fmtD(f).replace(/ de /g, ' ') : '') + '</small></span></div>';
      }).join('') + '</div>';
    }
    var i = stIdx(o);
    return '<div class="stepper" aria-label="Avance del proceso">' + C.FLOW.map(function (s, k) {
      var cls = o.resultado && !o.fechas[s] && k < i ? 'skip' : k < i ? 'done' : k === i ? 'now' : '';
      return '<div class="step ' + cls + '"' + (k === i ? ' aria-current="step"' : '') + '><span class="c">' + (cls === 'skip' ? '–' : k < i ? '✓' : k + 1) + '</span><span>' + C.ST[s].short + '<small>' + (cls === 'skip' ? 'Omitida' : o.fechas[s] ? fmtD(o.fechas[s]).replace(/ de /g, ' ') : '') + '</small></span></div>';
    }).join('') + '</div>';
  }

  function viewOT(id) {
    var o = getOT(id);
    if (!o || !canSee(o)) return '<div class="empty">No se encontró la orden o no tiene acceso a ella. <a href="#/">Volver</a></div>';
    // marcar notificaciones de esta OT como leídas
    DB.notifs.forEach(function (n) { if (n.to === ME.id && n.otId === id) n.leida = true; }); save();
    var e = eq(o.equipoId), c = cli(o.clienteId);
    var falt = docsFaltan(o).length;
    var tabs = [['resumen', 'Resumen y diagnóstico'], ['cotizacion', 'Presupuesto']].concat(isCli() ? [] : [['trabajo', 'Trabajo técnico']], ME.rol !== 'tecnico' ? [['documentos', 'Documentos' + (falt ? ' (' + falt + ' pend.)' : '')]] : [], [['entrega', isCli() ? 'Entrega' : 'Calidad y entrega'], ['mensajes', 'Mensajes (' + o.mensajes.filter(function (m) { return ME.rol !== 'cliente' || !m.interno; }).length + ')']], ME.rol === 'jefe' ? [['historial', 'Trazabilidad']] : []);
    var tab = UI.tab[id] || 'resumen';
    if (!tabs.some(function (t) { return t[0] === tab; })) tab = 'resumen';
    var report = (ME.rol !== 'cliente' && stIdx(o) >= 5) || stIdx(o) >= 7;
    var pl = planta(o.clienteId, o.plantaId), sp = superv(o.clienteId, o.plantaId, o.supervisorId);
    return '<div class="row no-print" style="margin-bottom:10px"><a href="#/ordenes" class="small">← Volver a órdenes</a></div>' +
      '<section class="ot-head"><div class="ot-title"><h1>' + o.id + '</h1>' + badge(o.estado) + resBadge(o) + (o.garantiaDe ? '<span class="badge gar">Garantía</span>' : '') + prio(o.prioridad) + slaHtml(o) +
      '<span style="margin-left:auto" class="row">' + (report ? '<a class="btn btn-o btn-sm" href="#/informe/' + o.id + '">Informe técnico</a>' : '') + (salidaOk(o) ? '<a class="btn btn-o btn-sm" href="#/salida/' + o.id + '">Informe de salida</a>' : '') + '</span></div>' +
      '<dl class="meta"><div><dt>Cliente</dt><dd>' + esc(c.nombre) + '</dd></div><div><dt>Planta</dt><dd>' + esc(pl ? pl.nombre : '—') + '</dd></div><div><dt>Supervisor</dt><dd>' + esc(sp ? sp.nombre : '—') + '</dd></div><div><dt>Empresa emisora</dt><dd>' + esc(emisora(o.emisoraId).razon) + '</dd></div><div><dt>Equipo</dt><dd><a href="#/equipo/' + e.id + '">' + eqName(e) + '</a></dd></div><div><dt>Serie / TAG</dt><dd>' + esc(e.serie || '—') + ' / ' + esc(e.tag || '—') + '</dd></div>' +
      '<div><dt>Servicio</dt><dd>' + esc(svc(o.servicio)) + '</dd></div><div><dt>Modalidad</dt><dd>' + (o.modalidad === 'taller' ? 'En taller' : 'En terreno') + '</dd></div><div><dt>Técnico</dt><dd>' + (o.tecnicoId ? esc(user(o.tecnicoId).nombre) : 'Sin asignar') + '</dd></div>' +
      '<div><dt>Creada</dt><dd>' + fmtD(o.creada) + '</dd></div><div><dt>Plazo comprometido</dt><dd>' + fmtD(o.plazoCompromiso) + '</dd></div>' + (facDe(o) && ME.rol !== 'tecnico' ? '<div><dt>Factura</dt><dd><a href="#/factura/' + facDe(o).id + '">N° ' + facDe(o).numero + '</a> · ' + facBadge(facDe(o)) + '</dd></div>' : '') + '</dl>' + stepper(o) + '</section>' +
      '<div class="cols"><div class="panel"><div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" aria-selected="' + (t[0] === tab) + '" class="' + (t[0] === tab ? 'on' : '') + '" data-tab="' + t[0] + '" data-id="' + o.id + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div role="tabpanel">' + ({ resumen: tabResumen, trabajo: tabTrabajo, cotizacion: tabCot, documentos: tabDocs, entrega: tabEntrega, mensajes: tabMsgs, historial: tabHist })[tab](o) + '</div></div>' +
      '<aside class="stack">' + actionPanel(o) + sideInfo(o) + '</aside></div>';
  }

  function sideInfo(o) {
    var c = cli(o.clienteId), s = user(o.solicitanteId), pl = planta(o.clienteId, o.plantaId), sp = superv(o.clienteId, o.plantaId, o.supervisorId);
    return '<section class="panel"><h2 style="font-size:16px;margin-bottom:10px">Contactos</h2><dl class="kv" style="grid-template-columns:100px 1fr"><dt>Solicitante</dt><dd>' + esc(s.nombre) + '<br><span class="muted small">' + esc(s.email || '') + '</span></dd>' +
      (sp ? '<dt>Supervisor</dt><dd>' + esc(sp.nombre) + (sp.cargo ? '<br><span class="muted small">' + esc(sp.cargo) + '</span>' : '') + '<br><span class="muted small">' + esc([sp.email, sp.telefono].filter(Boolean).join(' · ')) + '</span></dd>' : '') +
      (pl ? '<dt>Planta</dt><dd>' + esc(pl.nombre) + '<br><span class="muted small">' + esc([pl.direccion, pl.comuna].filter(Boolean).join(', ')) + '</span></dd>' : '') +
      (ME.rol !== 'cliente' ? '<dt>RUT</dt><dd>' + esc(c.rut) + '</dd><dt>Dirección</dt><dd>' + esc(c.direccion) + '</dd>' : '') +
      '<dt>Operaciones</dt><dd>' + esc(user(jefes()[0]).nombre) + '</dd>' + (o.tecnicoId ? '<dt>Técnico</dt><dd>' + esc(user(o.tecnicoId).nombre) + '</dd>' : '') + '</dl></section>';
  }

  function fForm(name, o, inner, cls) { return '<form class="form ' + (cls || '') + '" data-form="' + name + '" data-id="' + o.id + '">' + inner + '</form>'; }
  function tecOptions(sel) {
    return DB.users.filter(function (u) { return u.rol === 'tecnico'; }).map(function (t) {
      var n = DB.ots.filter(function (o) { return o.tecnicoId === t.id && active(o); }).length;
      return '<option value="' + t.id + '"' + (t.id === sel ? ' selected' : '') + '>' + esc(t.nombre) + ' — ' + esc(t.esp) + ' (' + n + ' activas)</option>';
    }).join('');
  }

  function actionPanel(o) {
    var st = o.estado, r = ME.rol, h = '';
    var wait = function (txt) { return '<div class="waiting"><strong>En espera.</strong> ' + txt + (waitingFor(o) ? '<br><span class="small">Responsable: ' + esc(waitingFor(o)) + '</span>' : '') + '</div>'; };
    if (st === 'solicitada') {
      if (r === 'jefe') h = '<div class="action-panel"><h2>' + (o.recepcion ? 'Asignar técnico' : 'Aceptar y asignar') + '</h2>' + (o.recepcion ? '<div class="note">Equipo ya recibido en taller con la guía N° ' + esc(o.recepcion.guia) + '. Al asignar, la orden pasa directo a diagnóstico.</div>' : '') + fForm('asignar', o, '<label class="f"><span>Técnico <span class="req">*</span></span><select name="tecnicoId" required><option value="">Seleccione…</option>' + tecOptions() + '</select></label><label class="f">Criticidad<select name="prioridad">' + critOpts(o.prioridad) + '</select></label><label class="f">Empresa emisora<select name="emisoraId">' + DB.emisoras.map(function (e) { return '<option value="' + e.id + '"' + (e.id === o.emisoraId ? ' selected' : '') + '>' + esc(e.razon) + '</option>'; }).join('') + '</select></label><label class="f">Instrucción para el técnico (interna)<textarea name="nota" style="min-height:70px"></textarea></label><button class="btn btn-p btn-block">Aceptar y asignar</button>') +
        '<details><summary class="small" style="font-size:14px">Rechazar solicitud</summary>' + fForm('rechazar', o, '<label class="f"><span>Motivo (se informa al cliente) <span class="req">*</span></span><textarea name="motivo" required></textarea></label><button class="btn btn-bad btn-block">Rechazar</button>') + '</details></div>';
      else if (r === 'cliente') h = wait('Operaciones está revisando su solicitud.') + fForm('cancelar', o, '<input type="hidden" name="motivo" value="Cancelada por el cliente antes de ser aceptada"><button class="btn btn-g btn-sm">Cancelar solicitud</button>');
    } else if (st === 'asignada') {
      if (myTurn(o)) h = '<div class="action-panel"><h2>' + (o.modalidad === 'taller' ? 'Recepción del equipo' : 'Inicio del trabajo en terreno') + '</h2>' + fForm('recepcion', o, '<label class="check"><input type="checkbox" required> ' + (o.modalidad === 'taller' ? 'Confirmo que el equipo llegó al taller' : 'Confirmo que realicé la visita') + '</label><label class="f">Estado del equipo al llegar<textarea name="estadoLlegada" placeholder="Golpes, piezas faltantes, placa legible…" style="min-height:70px"></textarea></label><button class="btn btn-p btn-block">Iniciar diagnóstico</button>') + '</div>';
      else h = wait('El técnico debe registrar la recepción del equipo.');
    } else if (st === 'diagnostico') {
      if (myTurn(o)) h = '<div class="action-panel"><h2>Diagnóstico</h2><p class="small muted">Registre mediciones iniciales y repuestos estimados en «Trabajo técnico» antes de enviar.</p>' + fForm('diagnostico', o, '<label class="f"><span>Diagnóstico <span class="req">*</span></span><textarea name="texto" required></textarea></label><label class="f">Causa probable<input name="causa"></label><label class="f">Trabajo recomendado<textarea name="recomendacion" style="min-height:70px"></textarea></label><label class="f">Horas de diagnóstico<input type="number" name="horas" min="0" step="0.5"></label><button class="btn btn-p btn-block">Enviar diagnóstico a operaciones</button>') + '</div>';
      else h = wait('El técnico está diagnosticando el equipo.');
    } else if (st === 'cotizacion') {
      if (r === 'jefe') {
        h = '<div class="action-panel"><h2>' + (o.cotizacion ? 'Revisar presupuesto' : 'Preparar presupuesto') + '</h2>' + (o.cotizacion && o.cotizacion.respuesta && !o.cotizacion.respuesta.aprobada ? '<div class="note warn">El cliente rechazó el presupuesto anterior: «' + esc(o.cotizacion.respuesta.comentario) + '»</div>' : '') +
          (o.diagnostico ? '<div class="note"><strong>Diagnóstico:</strong> ' + esc(o.diagnostico.texto) + '</div>' : '') +
          '<p class="small">Arme el presupuesto en UF o en pesos, con trabajos del catálogo sugeridos según el tipo y la potencia del equipo, o con ítems libres.</p>' +
          '<a class="btn btn-p btn-block" href="#/presupuestar/' + o.id + '">' + (o.cotizacion ? 'Revisar y reenviar presupuesto' : 'Preparar presupuesto') + '</a>' +
          '<details><summary class="small" style="font-size:14px">Cancelar la orden</summary>' + fForm('cancelar', o, '<label class="f">Motivo<textarea name="motivo"></textarea></label><button class="btn btn-bad btn-block">Cancelar orden</button>') + '</details></div>';
      } else h = wait(r === 'cliente' ? 'Estamos preparando su presupuesto a partir del diagnóstico.' : 'Operaciones está preparando el presupuesto.');
    } else if (st === 'aprobacion') {
      var tot = neto(o.cotizacion) * (1 + IVA);
      var summary = '<div class="note"><strong>' + esc(o.cotizacion.numero) + '</strong> · Total ' + money(tot) + ' IVA incluido' + (o.cotizacion.moneda === 'UF' ? ' (' + fmtUF(netoMon(o.cotizacion) * (1 + IVA)) + ')' : '') + ' · ' + esc(formaPago(o.cotizacion.formaPago).t) + ' · Plazo ' + o.cotizacion.plazoDias + ' días · Garantía ' + o.cotizacion.garantiaMeses + ' meses<br><a href="#/presupuesto/' + o.id + '">Ver presupuesto completo</a></div>';
      if (r === 'cliente') h = '<div class="action-panel"><h2>Su respuesta al presupuesto</h2>' + summary + fForm('aprobar', o, '<label class="f">N° de orden de compra<input name="oc" value="' + esc(docNum(o, 'OC')) + '"></label><label class="f">Comentario<input name="comentario"></label><button class="btn btn-p btn-block">Aprobar presupuesto</button>') +
        '<details><summary class="small" style="font-size:14px">No reparar: retirar el equipo sin reparar</summary>' + fForm('sinReparar', o, '<input type="hidden" name="tipo" value="devuelto"><p class="small muted">El equipo se le devuelve sin intervenir y la orden se cierra sin garantía.</p><label class="f"><span>Motivo <span class="req">*</span></span><textarea name="motivo" required style="min-height:60px"></textarea></label><button class="btn btn-bad btn-block">Retirar sin reparar</button>') + '</details>' +
        '<details><summary class="small" style="font-size:14px">Rechazar o pedir cambios</summary>' + fForm('rechazarCot', o, '<label class="f"><span>¿Qué debemos cambiar? <span class="req">*</span></span><textarea name="motivo" required></textarea></label><button class="btn btn-bad btn-block">Enviar respuesta</button>') + '</details></div>';
      else if (r === 'jefe') h = wait('El cliente debe aprobar el presupuesto.') + '<details class="panel"><summary class="small" style="font-size:14px">Registrar aprobación recibida por correo o teléfono</summary>' + fForm('aprobar', o, summary + '<label class="f">N° de orden de compra<input name="oc"></label><input type="hidden" name="comentario" value="Aprobación recibida fuera del sistema"><button class="btn btn-d btn-block">Registrar aprobación</button>') + '</details>';
      else h = wait('Esperando la aprobación del cliente para comenzar.');
    } else if (st === 'ejecucion') {
      if (myTurn(o)) {
        var pend = o.checklist.filter(function (x) { return !x.ok; }).length;
        h = '<div class="action-panel"><h2>Ejecución del trabajo</h2>' + (o.qa && o.qa.resultado === 'devuelto' ? '<div class="note bad"><strong>Observación de calidad:</strong> ' + esc(o.qa.obs) + '</div>' : '') +
          '<div><div class="row" style="justify-content:space-between"><strong>Avance ' + o.avance + '%</strong><span class="small muted">' + (o.checklist.length - pend) + '/' + o.checklist.length + ' tareas</span></div><div class="progress"><span style="width:' + o.avance + '%"></span></div></div>' +
          fForm('avance', o, '<label class="f"><span>Nuevo avance: <output id="pv">' + o.avance + '</output>%</span><input type="range" name="pct" min="0" max="100" step="5" value="' + o.avance + '" oninput="document.getElementById(\'pv\').value=this.value"></label><label class="f">Nota<input name="nota" placeholder="Qué se hizo"></label><button class="btn btn-d btn-block">Registrar avance</button>') +
          '<hr style="border:0;border-top:1px solid var(--line);width:100%">' + fForm('enviarQA', o, (pend ? '<label class="check"><input type="checkbox" name="confirma"> Las ' + pend + ' tareas sin marcar no aplican a este equipo</label>' : '') + '<label class="f">Comentario final<input name="nota"></label><button class="btn btn-p btn-block">Enviar a control de calidad</button>') + '</div>';
      } else h = wait(r === 'cliente' ? 'Su equipo está en reparación. Le avisaremos cuando esté listo para coordinar la entrega.' : 'El técnico está ejecutando el trabajo (' + o.avance + '%).');
    } else if (st === 'revision') {
      if (r === 'jefe') {
        var fin = o.mediciones.filter(function (m) { return m.etapa === 'Final'; }).length, hs = o.horas.reduce(function (a, x) { return a + x.horas; }, 0);
        h = '<div class="action-panel"><h2>Control de calidad</h2><ul class="checklist small"><li>' + (o.avance === 100 ? '✓' : '✗') + ' Avance 100%</li><li>' + (o.checklist.every(function (x) { return x.ok; }) ? '✓' : '•') + ' Tareas: ' + o.checklist.filter(function (x) { return x.ok; }).length + '/' + o.checklist.length + '</li><li>' + (fin ? '✓' : '✗') + ' Mediciones finales: ' + fin + '</li><li>' + (o.fotos.length ? '✓' : '✗') + ' Fotos: ' + o.fotos.length + '</li><li>• Horas registradas: ' + hs + ' h</li></ul>' +
          '<a class="btn btn-o btn-sm" href="#/informe/' + o.id + '">Revisar informe técnico</a>' +
          fForm('aprobarQA', o, '<label class="f">Observaciones<textarea name="obs" style="min-height:60px" placeholder="Conforme."></textarea></label><button class="btn btn-p btn-block">Aprobar y avisar al cliente</button>') +
          '<details><summary class="small" style="font-size:14px">Devolver al técnico</summary>' + fForm('devolverQA', o, '<label class="f"><span>Qué debe corregir <span class="req">*</span></span><textarea name="obs" required></textarea></label><label class="check"><input type="checkbox" name="registrarNC" checked> Registrar como salida no conforme</label><button class="btn btn-bad btn-block">Devolver</button>') + '</details></div>';
      } else h = wait(r === 'cliente' ? 'Su equipo está en reparación. Le avisaremos cuando esté listo para coordinar la entrega.' : 'Operaciones está revisando el trabajo.');
    } else if (st === 'despacho') {
      var coord = '<div class="radio-cards"><label><input type="radio" name="tipo" value="despacho" checked><span><strong>Despacho</strong><br><span class="hint">Serteacom lo lleva.</span></span></label><label><input type="radio" name="tipo" value="retiro"><span><strong>Retiro en taller</strong><br><span class="hint">Colina.</span></span></label></div>' +
        '<label class="f"><span>Fecha <span class="req">*</span></span>' + fDate('fecha', ymd(new Date(Date.now() + 2 * DAY)), { req: true }) + '</label><label class="f">Dirección de despacho<input name="direccion" value="' + esc(cli(o.clienteId).direccion) + '"></label><label class="f">Contacto que recibe<input name="contacto" value="' + esc(user(o.solicitanteId).nombre) + '"></label>';
      if (r === 'cliente') h = '<div class="action-panel"><h2>' + (o.resultado ? 'Coordine la devolución de su equipo' : 'Su equipo está listo') + '</h2><p class="small">' + (o.resultado ? esc(RESULTADOS[o.resultado]) + ': ' + esc(o.resultadoMotivo) + '. ' : 'El trabajo está terminado. ') + 'Coordine la entrega.</p>' + fForm('coordinar', o, coord + '<button class="btn btn-p btn-block">Confirmar entrega</button>') + '</div>';
      else if (r === 'jefe') h = wait('El cliente fue notificado y debe coordinar la entrega.') + '<div class="row">' + fForm('reaviso', o, '<button class="btn btn-o btn-sm">Reenviar aviso al cliente</button>') + '</div><details class="panel"><summary class="small" style="font-size:14px">Registrar coordinación acordada por teléfono</summary>' + fForm('coordinar', o, coord + '<button class="btn btn-d btn-block">Registrar</button>') + '</details>';
      else h = wait('Esperando que el cliente coordine la entrega.');
    } else if (st === 'coordinado') {
      if (r === 'jefe') h = '<div class="action-panel"><h2>Registrar ' + (o.despacho.tipo === 'retiro' ? 'retiro' : 'despacho') + '</h2><div class="note">' + (o.despacho.tipo === 'retiro' ? 'Retiro en taller' : 'Despacho a ' + esc(o.despacho.direccion)) + ' · ' + fmtD(o.despacho.fechaPropuesta) + '</div>' +
        fForm('despachar', o, '<label class="f">N° guía de despacho<input name="guia"></label><label class="f">Transportista<input name="transportista" value="' + (o.despacho.tipo === 'retiro' ? 'Retiro por el cliente' : 'Transporte propio') + '"></label><label class="f">Fecha' + fDate('fecha', hoy(), { noFutura: true }) + '</label><button class="btn btn-p btn-block">Registrar entrega</button>') + '</div>';
      else h = wait('Entrega coordinada para el ' + fmtD(o.despacho.fechaPropuesta) + '.');
    } else if (st === 'entregada') {
      if (r === 'cliente') h = '<div class="action-panel"><h2>Confirme la recepción</h2>' + fForm('recepcionCliente', o, '<fieldset style="padding:10px 12px"><legend class="small">¿Cómo evalúa el servicio?</legend><div class="row">' + [1, 2, 3, 4, 5].map(function (n) { return '<label class="check"><input type="radio" name="nota" value="' + n + '"' + (n === 5 ? ' checked' : '') + '> ' + n + '</label>'; }).join('') + '</div></fieldset><label class="f">Comentario<textarea name="comentario" style="min-height:60px"></textarea></label><button class="btn btn-p btn-block">Confirmar recepción conforme</button>') + '</div>';
      else if (r === 'jefe') h = wait('El cliente debe confirmar la recepción.') + fForm('recepcionCliente', o, '<button class="btn btn-g btn-sm">Cerrar sin evaluación del cliente</button>');
      else h = wait('Equipo entregado; falta la confirmación del cliente.');
    } else if (st === 'cerrada') {
      h = '<div class="note ' + (o.resultado ? 'bad' : 'ok') + '"><strong>Orden cerrada</strong> el ' + fmtD(o.fechas.cerrada) + '.' + (o.resultado ? '<br>' + esc(RESULTADOS[o.resultado]) + '. Sin garantía.' : '') + (o.garantiaHasta ? '<br>Garantía vigente hasta el ' + fmtD(o.garantiaHasta) + '.' : '') + (o.evaluacion && o.evaluacion.nota ? '<br>Evaluación del cliente: ' + o.evaluacion.nota + '/5' : '') + '</div>';
      if (r === 'cliente') h += '<a class="btn btn-o" href="#/nueva">Solicitar un nuevo trabajo</a>';
    } else h = '<div class="note bad">Orden ' + C.ST[st].l.toLowerCase() + '.</div>';
    if (r === 'jefe' && ['diagnostico', 'cotizacion', 'aprobacion'].indexOf(st) >= 0) h += '<details class="panel"><summary class="small" style="font-size:14px">Cerrar sin reparación</summary>' + fForm('sinReparar', o, '<div class="radio-cards"><label><input type="radio" name="tipo" value="baja" checked><span><strong>De baja</strong><br><span class="hint">Sin reparación posible.</span></span></label><label><input type="radio" name="tipo" value="devuelto"><span><strong>Devuelto sin reparar</strong><br><span class="hint">El cliente no autoriza o retira.</span></span></label></div><label class="f"><span>Motivo <span class="req">*</span></span><textarea name="motivo" required style="min-height:60px"></textarea></label><p class="small muted">Pasa a coordinación de entrega y luego se cierra, sin garantía.</p><button class="btn btn-bad btn-block">Registrar cierre sin reparación</button>') + '</details>';
    if (r === 'jefe' && facturables(o.clienteId, o.emisoraId).indexOf(o) >= 0) h += '<section class="panel"><h2 style="font-size:16px;margin-bottom:8px">Facturación</h2><p class="small">' + (docsFaltan(o).length ? 'Falta ' + docsFaltan(o).join(' y ') + ' para facturar.' : 'Orden lista para facturar.') + '</p><a class="btn btn-o btn-block" href="#/facturar/' + o.id + '">Facturar esta orden</a></section>';
    if (r === 'jefe' && ST_PLAZO.indexOf(st) >= 0 && o.plazoCompromiso && o.cotizacion) h += '<details class="panel"><summary class="small" style="font-size:14px">Cambiar plazo de entrega</summary>' + fForm('plazo', o, '<p class="small muted">Plazo actual: ' + fmtD(o.plazoCompromiso) + '. El cambio queda en el historial y se avisa al cliente; la orden no cambia de etapa.</p><label class="f"><span>Nueva fecha de entrega <span class="req">*</span></span>' + fDate('fechaPlazo', isoDia(o.plazoCompromiso), { req: true }).replace('min="' + AMIN + '-01-01"', 'min="' + hoy() + '"') + '</label><label class="f"><span>Motivo <span class="req">*</span></span><textarea name="motivo" required style="min-height:60px"></textarea></label><button class="btn btn-d btn-block">Cambiar plazo</button>') + '</details>';
    if (r === 'jefe' && o.tecnicoId && active(o) && stIdx(o) >= 1 && stIdx(o) <= 6) h += '<details class="panel"><summary class="small" style="font-size:14px">Reasignar técnico</summary>' + fForm('reasignar', o, '<label class="f">Técnico<select name="tecnicoId">' + tecOptions(o.tecnicoId) + '</select></label><button class="btn btn-d btn-block">Reasignar</button>') + '</details>';
    return h;
  }

  function tabResumen(o) {
    var e = eq(o.equipoId);
    var showDiag = o.diagnostico && (ME.rol !== 'cliente' || stIdx(o) >= 4);
    var rc = o.recepcion;
    return '<div class="stack">' + garantiaLinks(o) + (rc ? '<section><h3 style="margin-bottom:10px">Recepción en taller</h3><dl class="kv"><dt>Guía de despacho de ingreso</dt><dd>N° ' + esc(rc.guia) + '</dd><dt>Fecha de ingreso</dt><dd>' + fmtD(rc.fecha) + (rc.yaEnTaller ? ' · el equipo ya estaba en taller' : '') + '</dd>' +
      '<dt>Ingreso por garantía</dt><dd>' + (rc.garantia ? 'Sí' : 'No') + '</dd><dt>Registró</dt><dd>' + esc(user(rc.user).nombre) + '</dd>' +
      (rc.foto ? '<dt>Foto de la guía</dt><dd><div class="thumbs"><figure>' + (rc.foto.data ? '<img src="' + rc.foto.data + '" alt="Foto de la guía de despacho ' + esc(rc.guia) + '">' : '<span class="noimg">Foto</span>') + '<figcaption>' + esc(rc.foto.nombre) + '</figcaption></figure></div></dd>' : '') + '</dl></section>' : '') +
      '<section><h3 style="margin-bottom:10px">' + (rc ? 'Trabajo solicitado' : 'Solicitud') + '</h3><dl class="kv"><dt>Falla o trabajo</dt><dd>' + esc(o.falla) + '</dd><dt>Fecha requerida</dt><dd>' + fmtD(o.fechaRequerida) + '</dd><dt>Orden de compra</dt><dd>' + esc(docNum(o, 'OC') || '—') + '</dd><dt>Adjuntos</dt><dd>' + (o.adjuntos.length ? o.adjuntos.map(esc).join(', ') : '—') + '</dd></dl></section>' +
      '<section><h3 style="margin-bottom:10px">Equipo</h3><dl class="kv"><dt>Equipo</dt><dd>' + eqName(e) + '</dd><dt>Serie</dt><dd>' + esc(serieTxt(e)) + '</dd><dt>Potencia / tensión</dt><dd>' + esc((e.potencia || '—') + ' / ' + (e.tension || '—')) + '</dd><dt>TAG / ubicación</dt><dd>' + esc(tagTxt(e) + ' · ' + (e.ubicacion || '—')) + (e.tagInterno && !isCli() ? ' · <a href="#/etiqueta/' + e.id + '">Etiqueta QR</a>' : '') + '</dd><dt>Historial</dt><dd><a href="#/equipo/' + e.id + '">Ver ' + DB.ots.filter(function (x) { return x.equipoId === e.id; }).length + ' orden(es) de este equipo →</a></dd></dl></section>' +
      (showDiag ? '<section><h3 style="margin-bottom:10px">Diagnóstico</h3><dl class="kv"><dt>Diagnóstico</dt><dd>' + esc(o.diagnostico.texto) + '</dd><dt>Causa probable</dt><dd>' + esc(o.diagnostico.causa || '—') + '</dd><dt>Recomendación</dt><dd>' + esc(o.diagnostico.recomendacion || '—') + '</dd><dt>Registrado por</dt><dd>' + esc(user(o.diagnostico.user).nombre) + ' · ' + fmtDT(o.diagnostico.fecha) + '</dd></dl></section>' : '<section><h3 style="margin-bottom:10px">Diagnóstico</h3><p class="muted small">' + (isCli() ? 'El diagnóstico estará disponible cuando reciba el presupuesto.' : 'Pendiente: el técnico aún no registra el diagnóstico.') + '</p></section>') +
      (stIdx(o) >= 5 && !isCli() ? '<section><h3 style="margin-bottom:10px">Avance</h3><div class="progress" style="margin-bottom:10px"><span style="width:' + o.avance + '%"></span></div>' + avancesList(o) + '</section>' : '') + '</div>';
  }
  // Enlaces de garantía (en ambas fichas) y resultado de cierre sin reparación
  function garantiaLinks(o) {
    var h = '', x = o.garantiaDe && getOT(o.garantiaDe);
    if (o.garantiaDe) h += '<div class="note ' + (o.garantiaVigente ? 'ok' : 'warn') + '"><strong>Reingreso por garantía</strong> de la orden ' + (x && canSee(x) ? '<a href="#/ot/' + x.id + '">' + x.id + '</a>' : esc(o.garantiaDe)) + ' · ' + (o.garantiaVigente ? 'garantía vigente al ingreso' : 'garantía vencida al ingreso') + (x && x.garantiaHasta ? ' (hasta el ' + fmtD(x.garantiaHasta) + ')' : '') + '.</div>';
    if ((o.reingresos || []).length) h += '<div class="note"><strong>Reingresos por garantía:</strong> ' + o.reingresos.map(function (id) { return '<a href="#/ot/' + id + '">' + id + '</a>'; }).join(', ') + '.</div>';
    if (o.resultado) h += '<div class="note bad"><strong>' + esc(RESULTADOS[o.resultado]) + '.</strong> ' + esc(o.resultadoMotivo || '') + '</div>';
    return h;
  }
  function avancesList(o) {
    if (!o.avances.length) return '<p class="muted small">Sin avances registrados.</p>';
    return '<ul class="timeline">' + o.avances.slice().reverse().map(function (a) { return '<li><span class="d or"></span><div><strong>' + a.pct + '%</strong> · ' + esc(a.nota) + '<div class="when">' + esc(user(a.user).nombre) + ' · ' + fmtDT(a.fecha) + '</div></div></li>'; }).join('') + '</ul>';
  }
  function tabTrabajo(o) {
    var canEdit = ME.rol === 'tecnico' && o.tecnicoId === ME.id && (o.estado === 'diagnostico' || o.estado === 'ejecucion');
    var isCli = ME.rol === 'cliente';
    if (isCli && stIdx(o) < 5) return '<p class="muted">El detalle del trabajo estará disponible cuando comience la reparación.</p>';
    var med = o.mediciones.filter(function (m) { return !isCli || m.etapa === 'Final' || stIdx(o) >= 7; });
    var h = '<div class="stack">';
    h += '<section><div class="panel-head" style="margin-bottom:8px"><h3>Tareas del servicio</h3><span class="small muted">' + o.checklist.filter(function (x) { return x.ok; }).length + ' de ' + o.checklist.length + '</span></div><ul class="checklist">' + o.checklist.map(function (x, i) {
      return '<li><label><input type="checkbox" data-check="' + i + '" data-id="' + o.id + '"' + (x.ok ? ' checked' : '') + (canEdit && o.estado === 'ejecucion' ? '' : ' disabled') + '> <span class="' + (x.ok ? 'ok' : '') + '">' + esc(x.item) + '</span></label></li>';
    }).join('') + '</ul></section>';
    h += '<section><h3 style="margin-bottom:8px">Mediciones</h3>' + (med.length ? '<div class="table-wrap"><table><thead><tr><th>Parámetro</th><th>Etapa</th><th>Valor</th><th>Registró</th></tr></thead><tbody>' + med.map(function (m) { return '<tr><td>' + esc(m.param) + '</td><td>' + esc(m.etapa) + '</td><td><strong>' + esc(m.valor) + '</strong> ' + esc(m.unidad) + '</td><td class="small muted">' + esc(user(m.user).nombre) + '<br>' + fmtDT(m.fecha) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small">Sin mediciones.</p>') +
      (canEdit ? fForm('medicion', o, '<div class="fgrid" style="grid-template-columns:1.4fr .8fr .6fr .8fr auto;align-items:end;gap:8px"><label class="f">Parámetro<input name="param" list="params" required></label><label class="f">Valor<input name="valor" required></label><label class="f">Unidad<input name="unidad" list="units"></label><label class="f">Etapa<select name="etapa"><option' + (o.estado === 'diagnostico' ? ' selected' : '') + '>Inicial</option><option' + (o.estado === 'ejecucion' ? ' selected' : '') + '>Final</option></select></label><button class="btn btn-d">Agregar</button></div><datalist id="params">' + C.PARAMS.map(function (p) { return '<option>' + p + '</option>'; }).join('') + '</datalist><datalist id="units">' + C.UNITS.filter(Boolean).map(function (p) { return '<option>' + p + '</option>'; }).join('') + '</datalist>', 'compact') : '') + '</section>';
    if (!isCli) {
      h += '<section><h3 style="margin-bottom:8px">Repuestos y materiales</h3>' + (o.repuestos.length ? '<div class="table-wrap"><table><thead><tr><th>Repuesto</th><th>Cant.</th><th>Tipo</th><th>Registró</th></tr></thead><tbody>' + o.repuestos.map(function (x) { return '<tr><td>' + esc(x.desc) + '</td><td>' + x.cant + '</td><td>' + (x.tipo === 'estimado' ? 'Estimado (diagnóstico)' : 'Utilizado') + '</td><td class="small muted">' + esc(user(x.user).nombre) + ' · ' + fmtD(x.fecha) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small">Sin repuestos registrados.</p>') +
        (canEdit ? fForm('repuesto', o, '<div class="fgrid" style="grid-template-columns:1fr 90px auto;align-items:end;gap:8px"><label class="f">Repuesto o material<input name="desc" required></label><label class="f">Cantidad<input type="number" name="cant" value="1" min="1"></label><button class="btn btn-d">Agregar</button></div>') : '') + '</section>';
      var tot = o.horas.reduce(function (a, x) { return a + x.horas; }, 0);
      h += '<section><h3 style="margin-bottom:8px">Horas hombre · ' + tot + ' h</h3>' + (o.horas.length ? '<div class="table-wrap"><table><thead><tr><th>Técnico</th><th>Fecha</th><th>Horas</th><th>Actividad</th></tr></thead><tbody>' + o.horas.map(function (x) { return '<tr><td>' + esc(user(x.tecId).nombre) + '</td><td>' + fmtD(x.fecha) + '</td><td>' + x.horas + '</td><td>' + esc(x.nota) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small">Sin horas registradas.</p>') +
        (canEdit ? fForm('horas', o, '<div class="fgrid" style="grid-template-columns:90px 1fr auto;align-items:end;gap:8px"><label class="f">Horas<input type="number" name="horas" min="0.5" step="0.5" required></label><label class="f">Actividad<input name="nota"></label><button class="btn btn-d">Registrar</button></div>') : '') + '</section>';
    }
    h += '<section><h3 style="margin-bottom:8px">Fotos</h3>' + (o.fotos.length ? '<div class="thumbs">' + o.fotos.map(function (f) { return '<figure>' + (f.data ? '<img src="' + f.data + '" alt="' + esc(f.nombre) + '">' : '<span class="noimg">Foto</span>') + '<figcaption>' + esc(f.nombre) + '<br>' + fmtD(f.fecha) + '</figcaption></figure>'; }).join('') + '</div>' : '<p class="muted small">Sin fotos.</p>') +
      (canEdit ? fForm('foto', o, '<div class="row"><label class="sr" for="ff">Fotos</label><input id="ff" type="file" accept="image/*" multiple capture="environment"><button class="btn btn-d">Subir fotos</button></div>') : '') + '</section>';
    h += '<section><h3 style="margin-bottom:8px">Registro de avance</h3>' + avancesList(o) + '</section></div>';
    return h;
  }
  // Tabla de ítems del presupuesto; el cliente ve el unitario con el recargo ya incluido
  function itemsTabla(q, interno) {
    var m = q.moneda || 'CLP';
    return '<div class="table-wrap"><table><thead><tr><th>Código</th><th>Descripción</th><th>Cant.</th><th>Unitario</th>' + (interno ? '<th>Recargo</th>' : '') + '<th style="text-align:right">Total</th></tr></thead><tbody>' + q.items.map(function (i) {
      var u = i.unit != null ? i.unit : i.precio, uc = interno ? u : Math.round(u * (1 + (i.recargo ? i.recargoPct / 100 : 0)) * 100) / 100;
      return '<tr><td class="nowrap">' + esc(i.codigo || '—') + '</td><td>' + esc(i.desc) + '</td><td>' + i.cant + '</td><td class="nowrap">' + fmtMon(uc, m) + '</td>' + (interno ? '<td>' + (i.recargo ? i.recargoPct + ' %' : '—') + '</td>' : '') + '<td style="text-align:right" class="nowrap">' + fmtMon(itemTotal(i), m) + '</td></tr>';
    }).join('') + totalesFilas(q, interno ? 5 : 4) + '</tbody></table></div>';
  }
  function totalesFilas(q, span) {
    var m = q.moneda || 'CLP', n = neto(q), fila = function (l, v, b) { return '<tr><td colspan="' + span + '" style="text-align:right">' + (b ? '<strong>' + l + '</strong>' : l) + '</td><td style="text-align:right" class="nowrap">' + (b ? '<strong>' + v + '</strong>' : v) + '</td></tr>'; };
    return (m === 'UF' ? fila('Neto en UF', fmtUF(netoMon(q))) + fila('Valor UF al ' + fmtD(q.fechaUF), '$' + fmtDec(q.valorUF)) : '') +
      fila('Neto', money(n)) + fila('IVA 19 %', money(n * IVA)) + fila('Total', money(n * (1 + IVA)), true);
  }
  function condicionesKV(q) {
    return '<dt>Forma de pago</dt><dd>' + esc(formaPago(q.formaPago).t) + '</dd><dt>Plazo de entrega</dt><dd>' + q.plazoDias + ' días desde la aprobación</dd><dt>Lugar de entrega</dt><dd>' + esc(q.lugarEntrega || '—') + '</dd>' +
      '<dt>Atención a</dt><dd>' + esc(q.atencionA || '—') + '</dd><dt>Vendedor</dt><dd>' + esc(q.vendedorId ? user(q.vendedorId).nombre : '—') + '</dd><dt>Garantía</dt><dd>' + q.garantiaMeses + ' meses</dd><dt>Validez</dt><dd>' + q.validez + ' días</dd>' +
      '<dt>Última reparación del equipo</dt><dd>' + (q.ultimaReparacion ? fmtD(q.ultimaReparacion) : 'Sin reparaciones anteriores registradas') + '</dd>' + (q.nota ? '<dt>Condiciones</dt><dd>' + esc(q.nota) + '</dd>' : '');
  }
  function tabCot(o) {
    if (!o.cotizacion) return '<p class="muted">Aún no hay presupuesto. Se prepara después del diagnóstico.</p>';
    if (ME.rol === 'tecnico') return '<p class="muted">El presupuesto lo gestiona el jefe de operaciones.</p><p>' + (o.cotizacion.respuesta ? (o.cotizacion.respuesta.aprobada ? 'Aprobado' : 'Rechazado') + ' el ' + fmtD(o.cotizacion.respuesta.fecha) : 'Pendiente de respuesta del cliente') + '</p>';
    var q = o.cotizacion, r = q.respuesta;
    return '<div class="stack"><div class="row" style="justify-content:space-between"><h3>' + esc(q.numero) + ' · ' + (q.moneda === 'UF' ? 'en UF' : 'en pesos') + '</h3><span class="row"><span class="muted small">Emitido ' + fmtD(q.fecha) + ' por ' + esc(emisora(q.emisoraId || o.emisoraId).razon) + '</span><a class="btn btn-o btn-sm" href="#/presupuesto/' + o.id + '">Ver e imprimir</a></span></div>' +
      itemsTabla(q, !isCli()) + '<dl class="kv">' + condicionesKV(q) +
      '<dt>Respuesta del cliente</dt><dd>' + (r ? (r.aprobada ? '<span class="badge st-cerrada">Aprobado</span> ' : '<span class="badge st-rechazada">Rechazado</span> ') + fmtDT(r.fecha) + ' · ' + esc(user(r.user).nombre) + (r.oc ? ' · OC ' + esc(r.oc) : '') + (r.comentario ? '<br>«' + esc(r.comentario) + '»' : '') : 'Pendiente') + '</dd>' +
      ((q.cambiosPlazo || []).length ? '<dt>Cambios de plazo</dt><dd><ul class="timeline">' + q.cambiosPlazo.slice().reverse().map(function (c) { return '<li><span class="d or"></span><div>' + fmtD(c.antes) + ' → <strong>' + fmtD(c.despues) + '</strong><br><span class="small">' + esc(c.motivo) + '</span><div class="when">' + esc(user(c.user).nombre) + ' · ' + fmtDT(c.fecha) + '</div></div></li>'; }).join('') + '</ul></dd>' : '') + '</dl></div>';
  }
  // Presupuesto imprimible con los datos de la empresa emisora
  function viewPresupuesto(id) {
    var o = getOT(id);
    if (!o || !canSee(o) || ME.rol === 'tecnico' || !o.cotizacion) return '<div class="empty">Sin acceso o sin presupuesto. <a href="#/">Volver</a></div>';
    var q = o.cotizacion, emId = q.emisoraId || o.emisoraId, m = emisora(emId), c = cli(o.clienteId), e = eq(o.equipoId), pl = planta(o.clienteId, o.plantaId);
    return '<div class="row no-print" style="justify-content:space-between;margin-bottom:14px"><a href="#/ot/' + o.id + '" class="small">← Volver a la orden</a><button class="btn btn-p" data-act="print">Imprimir o guardar PDF</button></div>' +
      '<article class="report"><div class="head"><div><div class="row" style="gap:10px"><span class="brand-mark">' + GEAR + '</span><strong class="report-logo">SERTEACOM</strong></div><p class="small muted" style="margin-top:6px">' + emisoraTxt(emId) + (m.telefono ? '<br>Teléfono ' + esc(m.telefono) : '') + '</p></div>' +
      '<div style="text-align:right"><h1 style="font-size:22px">Presupuesto</h1><p><strong>' + esc(q.numero) + '</strong></p><p class="small muted">Emitido ' + fmtD(q.fecha) + ' · válido ' + q.validez + ' días<br>Orden ' + o.id + '</p></div></div>' +
      '<h2>Cliente</h2><dl class="kv"><dt>Razón social</dt><dd>' + esc(c.nombre) + ' · RUT ' + esc(c.rut) + '</dd><dt>Planta</dt><dd>' + esc(pl ? pl.nombre + ' · ' + [pl.direccion, pl.comuna].filter(Boolean).join(', ') : '—') + '</dd><dt>Atención a</dt><dd>' + esc(q.atencionA || '—') + '</dd></dl>' +
      '<h2>Equipo</h2><dl class="kv"><dt>Equipo</dt><dd>' + eqName(e) + '</dd><dt>Serie / TAG</dt><dd>' + esc(serieTxt(e)) + ' / ' + esc(tagTxt(e)) + '</dd><dt>Potencia</dt><dd>' + esc(e.potencia || '—') + (/hp|cv/i.test(e.potencia || '') && potKW(e.potencia) != null ? ' (' + fmtDec(potKW(e.potencia)) + ' kW)' : '') + '</dd><dt>Servicio</dt><dd>' + esc(svc(o.servicio)) + '</dd>' + (o.diagnostico ? '<dt>Diagnóstico</dt><dd>' + esc(o.diagnostico.texto) + '</dd>' : '') + '</dl>' +
      '<h2>Detalle</h2>' + itemsTabla(q, false) + '<h2>Condiciones</h2><dl class="kv">' + condicionesKV(q) + '</dl>' +
      '<div class="sign"><div>' + esc(q.vendedorId ? user(q.vendedorId).nombre : '') + '<br><span class="muted">Vendedor · ' + esc(m.razon) + '</span></div><div><br><span class="muted">Aceptación del cliente (nombre, firma y OC)</span></div></div></article>';
  }
  // Fila editable de un ítem del presupuesto
  function qrow(i, moneda) {
    i = i || {};
    var u = i.unit != null ? i.unit : i.precio;
    var uv = u === '' || u == null ? '' : moneda === 'UF' ? fmtDec(u) : fmtN(u);
    return '<tr class="qrow"><td><input data-q="codigo" aria-label="Código" value="' + esc(i.codigo || '') + '" readonly tabindex="-1" style="width:96px;background:var(--ground)"></td>' +
      '<td><input data-q="desc" aria-label="Descripción" value="' + esc(i.desc || '') + '" style="min-width:220px;width:100%"></td>' +
      '<td><input data-q="cant" aria-label="Cantidad" inputmode="numeric" value="' + esc(i.cant || '') + '" style="width:58px"></td>' +
      '<td><input data-q="unit" aria-label="Unitario" inputmode="decimal" value="' + esc(uv) + '" style="width:112px"></td>' +
      '<td class="nowrap"><label class="check"><input type="checkbox" data-q="rec"' + (i.recargo ? ' checked' : '') + '> Sí</label></td>' +
      '<td><input data-q="pct" aria-label="Recargo %" inputmode="numeric" value="' + esc(i.recargo ? i.recargoPct : '') + '" style="width:56px"></td>' +
      '<td data-q-total class="nowrap" style="text-align:right">—</td><td><button type="button" class="btn btn-g btn-sm" data-act="delrow" aria-label="Quitar ítem">✕</button></td></tr>';
  }
  // Trabajos del catálogo que corresponden al tipo y la potencia del equipo
  function sugerencias(e) {
    var kw = potKW(e.potencia), t = normTxt(e.tipo);
    return DB.catalogo.filter(function (k) {
      if (k.tipoEquipo && normTxt(k.tipoEquipo) !== t) return false;
      if (k.potMin == null || k.potMax == null) return true;
      return kw == null || (kw >= k.potMin && kw <= k.potMax);
    });
  }
  function viewPresupuestar(id) {
    var o = getOT(id);
    if (!o || !canSee(o)) return '<div class="empty">No se encontró la orden.</div>';
    if (o.estado !== 'cotizacion') return '<div class="empty">La orden ' + o.id + ' no está en preparación de presupuesto. <a href="#/ot/' + o.id + '">Volver a la orden</a></div>';
    var e = eq(o.equipoId), q = o.cotizacion, moneda = q ? q.moneda || 'CLP' : 'CLP', uf = obtenerValorUF(), kw = potKW(e.potencia), ur = ultimaReparacion(o.equipoId, o.id);
    var pl = planta(o.clienteId, o.plantaId), sp = superv(o.clienteId, o.plantaId, o.supervisorId);
    var rows = q ? q.items : [{ desc: 'Mano de obra: ' + svc(o.servicio), cant: 1 }].concat(o.repuestos.filter(function (x) { return x.tipo === 'estimado'; }).map(function (x) { return { desc: x.desc, cant: x.cant }; }));
    var gx = o.garantiaDe && getOT(o.garantiaDe);
    if (!q && o.garantiaDe && o.garantiaVigente) rows = [{ desc: 'Reparación en garantía (orden original ' + o.garantiaDe + ')', cant: 1, unit: 0 }].concat(o.repuestos.filter(function (x) { return x.tipo === 'estimado'; }).map(function (x) { return { desc: x.desc, cant: x.cant, unit: 0 }; }));
    var sug = sugerencias(e);
    var sel = function (name, opts, val) { return '<select name="' + name + '">' + opts.map(function (x) { return '<option value="' + x[0] + '"' + (String(x[0]) === String(val) ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>'; };
    return '<div class="row" style="margin-bottom:10px"><a href="#/ot/' + o.id + '" class="small">← Volver a la orden</a></div>' +
      head((q ? 'Revisar presupuesto · ' : 'Preparar presupuesto · ') + o.id, esc(cli(o.clienteId).nombre) + ' · ' + eqName(e) + ' · ' + esc(svc(o.servicio))) +
      '<form class="form" data-form="cotizar" data-id="' + o.id + '" novalidate><div class="stack" style="gap:18px">' +
      (q && q.respuesta && !q.respuesta.aprobada ? '<div class="note warn">El cliente rechazó el presupuesto anterior: «' + esc(q.respuesta.comentario) + '»</div>' : '') +
      (o.garantiaDe ? '<div class="note ' + (o.garantiaVigente ? 'ok' : 'warn') + '"><strong>Reingreso por garantía</strong> de la orden <a href="#/ot/' + o.garantiaDe + '">' + o.garantiaDe + '</a>' + (gx ? ' · ' + garantiaTxt(gx) : '') + '. ' + (o.garantiaVigente ? 'El presupuesto se propone en $0; puede modificarlo si la falla no está cubierta.' : 'La garantía no estaba vigente al ingreso: se presupuesta normalmente.') + '</div>' : '') +
      '<section class="panel"><dl class="kv" style="grid-template-columns:200px 1fr"><dt>Equipo</dt><dd>' + eqName(e) + ' · Serie ' + esc(serieTxt(e)) + '</dd><dt>Potencia</dt><dd>' + esc(e.potencia || '—') + (kw != null ? ' → ' + fmtPot(kw) : ' (no se pudo leer; se muestran todos los trabajos del tipo)') + '</dd>' +
      '<dt>Última reparación del equipo</dt><dd>' + (ur ? fmtD(ur.fecha) + ' · <a href="#/ot/' + ur.ot + '">' + ur.ot + '</a>' : 'Sin reparaciones anteriores registradas') + '</dd>' + (o.diagnostico ? '<dt>Diagnóstico</dt><dd>' + esc(o.diagnostico.texto) + '</dd>' : '') + '</dl></section>' +
      '<section class="panel"><h2 style="margin-bottom:12px">Condiciones</h2><div class="fgrid">' +
      '<label class="f"><span>Empresa emisora <span class="req">*</span></span>' + sel('emisoraId', DB.emisoras.map(function (x) { return [x.id, x.razon]; }), (q && q.emisoraId) || o.emisoraId) + '</label>' +
      '<div><span class="flabel">Moneda <span class="req">*</span></span><div class="radio-cards"><label><input type="radio" name="moneda" value="CLP" data-moneda' + (moneda === 'CLP' ? ' checked' : '') + '><span><strong>Pesos (CLP)</strong></span></label><label><input type="radio" name="moneda" value="UF" data-moneda' + (moneda === 'UF' ? ' checked' : '') + '><span><strong>UF</strong></span></label></div></div>' +
      '<label class="f" data-uf' + (moneda === 'UF' ? '' : ' hidden') + '><span>Valor de la UF del día <span class="req">*</span></span><input name="valorUF" inputmode="decimal" value="' + esc(q && q.valorUF ? fmtDec(q.valorUF) : uf ? fmtDec(uf.valor) : '') + '" placeholder="Ej.: 39.250,50"><span class="hint">Entre $' + fmtN(UF_MIN) + ' y $' + fmtN(UF_MAX) + '.' + (uf ? ' Último valor: $' + fmtDec(uf.valor) + ' (' + fmtD(uf.fecha) + ', ' + esc(uf.fuente) + ').' : '') + '</span></label>' +
      '<label class="f" data-uf' + (moneda === 'UF' ? '' : ' hidden') + '><span>Fecha del valor UF <span class="req">*</span></span>' + fDate('fechaUF', hoy(), { noFutura: true }) + '</label>' +
      '<label class="f"><span>Forma de pago <span class="req">*</span></span>' + sel('formaPago', C.FORMAS_PAGO.map(function (p) { return [p.k, p.t]; }), q && q.formaPago ? q.formaPago : '30') + '</label>' +
      '<label class="f"><span>Plazo de entrega (días) <span class="req">*</span></span><input name="plazo" inputmode="numeric" value="' + ((q && q.plazoDias) || 7) + '"></label>' +
      '<label class="f">Garantía (meses)<input name="garantia" inputmode="numeric" value="' + (q ? q.garantiaMeses : 6) + '"></label>' +
      '<label class="f">Validez (días)<input name="validez" inputmode="numeric" value="' + ((q && q.validez) || 15) + '"></label>' +
      '<label class="f">Lugar de entrega<input name="lugarEntrega" value="' + esc(q && q.lugarEntrega ? q.lugarEntrega : pl ? [pl.direccion, pl.comuna].filter(Boolean).join(', ') : '') + '"></label>' +
      '<label class="f">Atención a<input name="atencionA" value="' + esc(q && q.atencionA ? q.atencionA : sp ? sp.nombre : '') + '"></label>' +
      '<label class="f"><span>Vendedor <span class="req">*</span></span>' + sel('vendedorId', DB.users.filter(function (u) { return u.rol === 'jefe'; }).map(function (u) { return [u.id, u.nombre]; }), (q && q.vendedorId) || ME.id) + '</label></div></section>' +
      '<section class="panel"><div class="panel-head"><h2>Trabajos sugeridos del catálogo</h2><span class="small muted">Tipo «' + esc(e.tipo) + '»' + (kw != null ? ' · ' + fmtPot(kw) : '') + ' · ' + sug.length + ' trabajo(s)</span></div>' +
      (sug.length ? '<div class="table-wrap"><table><thead><tr><th>Código</th><th>Trabajo</th><th>Potencia</th><th>Precio</th><th><span class="sr">Agregar</span></th></tr></thead><tbody>' + sug.map(function (k) { return '<tr data-sug="' + esc(k.codigo) + '"><td class="nowrap">' + esc(k.codigo) + '</td><td>' + esc(k.desc) + '</td><td class="small">' + (k.potMin == null ? 'Cualquiera' : fmtDec(k.potMin) + '–' + fmtDec(k.potMax) + ' kW') + '</td><td class="nowrap">' + fmtMon(k.precio, k.moneda) + '</td><td><button type="button" class="btn btn-o btn-sm" data-act="addcat" data-cat="' + k.id + '">Agregar</button></td></tr>'; }).join('') + '</tbody></table></div><p class="hint">Si el trabajo está en otra moneda que el presupuesto, se convierte con el valor de la UF indicado.</p>' : '<p class="muted small">No hay trabajos del catálogo para este tipo y potencia. Use ítems libres o <a href="#/catalogo">complete el catálogo</a>.</p>') + '</section>' +
      '<section class="panel"><div class="panel-head"><h2>Ítems del presupuesto</h2><button type="button" class="btn btn-o btn-sm" data-act="addrow">+ Ítem libre</button></div>' +
      '<div class="table-wrap"><table class="qtable"><thead><tr><th>Código</th><th>Descripción</th><th>Cant.</th><th>Unitario <span data-monlbl>' + (moneda === 'UF' ? '(UF)' : '($)') + '</span></th><th>Recargo</th><th>%</th><th style="text-align:right">Total</th><th><span class="sr">Quitar</span></th></tr></thead><tbody data-qitems>' + rows.map(function (i) { return qrow(i, moneda); }).join('') + '</tbody></table></div>' +
      '<div class="qtot" data-qtot aria-live="polite"></div><p class="hint">Unitarios netos: en pesos sin decimales (ej.: 1.250.000); en UF con hasta 2 decimales (ej.: 12,50). Se agrega IVA 19 %.</p></section>' +
      '<section class="panel"><label class="f">Condiciones u observaciones<textarea name="nota" style="min-height:60px">' + esc(q ? q.nota : '') + '</textarea></label></section>' +
      '<div class="row"><button class="btn btn-p" type="submit">Enviar presupuesto al cliente</button><a class="btn btn-g" href="#/ot/' + o.id + '">Cancelar</a></div></div></form>';
  }
  // Recalcula los totales del formulario de presupuesto mientras se escribe
  function recalcPresupuesto(form) {
    var uf = form.querySelector('[name=moneda][value=UF]').checked, vuf = dec(form.valorUF.value), n = 0, ok = true;
    Array.prototype.forEach.call(form.querySelectorAll('[data-uf]'), function (el) { el.hidden = !uf; });
    form.querySelector('[data-monlbl]').textContent = uf ? '(UF)' : '($)';
    Array.prototype.forEach.call(form.querySelectorAll('.qrow'), function (r) {
      var g = function (k) { return r.querySelector('[data-q=' + k + ']'); };
      var cs = g('cant').value.trim(), us = g('unit').value.trim();
      var cn = /^\d+$/.test(cs) ? +cs : NaN, u = uf ? dec(us) : (montoErr(us, '') ? NaN : monto(us));
      g('pct').disabled = !g('rec').checked;
      var p = g('rec').checked ? (+g('pct').value || 0) : 0, t = Math.round(cn * u * (1 + p / 100) * 100) / 100;
      var cell = r.querySelector('[data-q-total]');
      if (!g('desc').value.trim() && !cs && !us) { cell.textContent = '—'; return; }
      if (isNaN(t)) { cell.textContent = us ? 'Revisar' : 'Falta unitario'; ok = false; return; }
      cell.textContent = uf ? fmtUF(t) : money(t); n += t;
    });
    var clp = uf ? (isNaN(vuf) ? NaN : Math.round(n * vuf)) : Math.round(n);
    form.querySelector('[data-qtot]').innerHTML = (uf ? '<span>Neto ' + fmtUF(n) + '</span>' : '') + '<span>Neto ' + (isNaN(clp) ? '— (indique el valor de la UF)' : money(clp)) + '</span><span>IVA ' + (isNaN(clp) ? '—' : money(clp * IVA)) + '</span><strong>Total ' + (isNaN(clp) ? '—' : money(clp * (1 + IVA))) + '</strong>' + (ok ? '' : '<span class="bad-txt">Hay ítems con valores por revisar</span>');
  }
  // Agrega un trabajo del catálogo como ítem (convierte UF↔CLP con el valor de la UF del formulario)
  function agregarCatalogo(form, k) {
    var uf = form.querySelector('[name=moneda][value=UF]').checked, vuf = dec(form.valorUF.value), u = k.precio;
    if (uf && k.moneda === 'CLP') { if (isNaN(vuf) || vuf <= 0) return toast('Indique primero el valor de la UF para convertir el precio.'); u = Math.round(k.precio / vuf * 100) / 100; }
    if (!uf && k.moneda === 'UF') { if (isNaN(vuf) || vuf <= 0) { var ufv = obtenerValorUF(); vuf = ufv ? ufv.valor : NaN; } if (isNaN(vuf)) return toast('No hay valor de la UF para convertir; elija la moneda UF e indíquelo.'); u = Math.round(k.precio * vuf); }
    var tb = form.querySelector('[data-qitems]'), vacia = Array.prototype.filter.call(tb.querySelectorAll('.qrow'), function (r) { return !r.querySelector('[data-q=desc]').value.trim() && !r.querySelector('[data-q=unit]').value.trim(); })[0];
    var tmp = document.createElement('tbody'); tmp.innerHTML = qrow({ codigo: k.codigo, desc: k.desc, cant: 1, unit: u }, uf ? 'UF' : 'CLP');
    if (vacia) tb.replaceChild(tmp.firstChild, vacia); else tb.appendChild(tmp.firstChild);
    recalcPresupuesto(form);
    toast('Agregado: ' + k.codigo + '.');
  }

  // ---------- Catálogo de trabajos (jefe)
  // ---------- Facturas
  function filtroSel(grupo, name, opts, val, label) {
    return '<label class="sr" for="' + grupo + '-' + name + '">' + label + '</label><select id="' + grupo + '-' + name + '" data-fgrupo="' + grupo + '" data-fname="' + name + '">' + opts.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === val ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>';
  }
  function facBadge(fa) { var st = isCli() ? estadoCli(fa) : fa.estado; return '<span class="badge fa-' + st + '">' + C.FAC_EST[st] + '</span>'; }
  function venceTxt(fa) {
    if (fa.estado === 'anulada' || saldo(fa) <= 0) return fmtD(fa.vence);
    var d = diasVencida(fa);
    return fmtD(fa.vence) + '<span class="sub' + (d > 0 ? ' bad-txt' : '') + '">' + (d > 0 ? 'Vencida hace ' + d + ' día' + (d === 1 ? '' : 's') : d === 0 ? 'Vence hoy' : 'Vence en ' + (-d) + ' día' + (d === -1 ? '' : 's')) + '</span>';
  }
  function viewFacturas() {
    UI.ff = UI.ff || { cliente: '', emisora: '', estado: '' };
    var jefe = ME.rol === 'jefe', F = UI.ff;
    var list = facVisibles().filter(function (fa) { return (!jefe || !F.cliente || fa.clienteId === F.cliente) && (!F.emisora || fa.emisoraId === F.emisora) && (!F.estado || (jefe ? fa.estado : estadoCli(fa)) === F.estado); })
      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.numero - a.numero; });
    var pg = paged(list, 'facturas'), estados = Object.keys(C.FAC_EST).filter(function (k) { return jefe || k !== 'factoring'; });
    return head(jefe ? 'Facturas' : 'Mis facturas', list.length + ' factura(s). Una factura agrupa una o más órdenes de trabajo.', jefe ? '<a class="btn btn-p" href="#/facturar">Nueva factura</a><a class="btn btn-o" href="#/cobranza">Cuentas por cobrar</a>' : '') +
      '<section class="panel"><div class="filters">' + (jefe ? filtroSel('ff', 'cliente', [['', 'Todos los clientes']].concat(DB.clientes.map(function (c) { return [c.id, c.nombre]; })), F.cliente, 'Cliente') : '') +
      filtroSel('ff', 'emisora', [['', 'Todas las empresas emisoras']].concat(DB.emisoras.map(function (e) { return [e.id, e.razon]; })), F.emisora, 'Empresa emisora') +
      filtroSel('ff', 'estado', [['', 'Todos los estados']].concat(estados.map(function (k) { return [k, C.FAC_EST[k]]; })), F.estado, 'Estado') +
      (F.cliente || F.emisora || F.estado ? '<button class="btn btn-g btn-sm" data-act="clearff">Limpiar filtros</button>' : '') + '</div>' +
      '<div class="table-wrap"><table><thead><tr><th>N°</th><th>Empresa emisora</th>' + (jefe ? '<th>Cliente</th>' : '') + '<th>Emisión</th><th>Órdenes</th><th style="text-align:right">Total</th><th style="text-align:right">Saldo</th><th>Vencimiento</th><th>Estado</th></tr></thead><tbody>' +
      (pg.rows.length ? pg.rows.map(function (fa) {
        return '<tr class="click" data-href="#/factura/' + fa.id + '" tabindex="0"><td><strong>' + fa.numero + '</strong></td><td>' + esc(emisora(fa.emisoraId).razon) + '</td>' + (jefe ? '<td>' + esc(cli(fa.clienteId).nombre) + '</td>' : '') + '<td class="nowrap">' + fmtD(fa.fecha) + '</td><td class="small nowrap">' + fa.otIds.join('<br>') + '</td><td style="text-align:right" class="nowrap">' + money(fa.total) + '</td><td style="text-align:right" class="nowrap">' + money(saldo(fa)) + '</td><td class="nowrap">' + venceTxt(fa) + '</td><td>' + facBadge(fa) + '</td></tr>';
      }).join('') : '<tr><td colspan="9" class="muted">No hay facturas con estos filtros.</td></tr>') + '</tbody></table></div>' + pg.nav + '</section>';
  }
  function viewFactura(id) {
    var fa = byId(DB.facturas, id);
    if (!fa || facVisibles().indexOf(fa) < 0) return '<div class="empty">No se encontró la factura o no tiene acceso a ella. <a href="#/">Volver</a></div>';
    var jefe = ME.rol === 'jefe', c = cli(fa.clienteId), s = saldo(fa), dv = diasVencida(fa);
    var ots = fa.otIds.map(getOT).filter(Boolean);
    return '<div class="row no-print" style="justify-content:space-between;margin-bottom:14px"><a href="#/facturas" class="small">← ' + (jefe ? 'Volver a facturas' : 'Volver a mis facturas') + '</a><button class="btn btn-p" data-act="print">Imprimir</button></div>' +
      '<div class="' + (jefe ? 'cols' : '') + '"><article class="report"' + (jefe ? ' style="max-width:none;margin:0"' : '') + '><div class="head"><div><div class="row" style="gap:10px"><span class="brand-mark">' + GEAR + '</span><strong class="report-logo">SERTEACOM</strong></div><p class="small muted" style="margin-top:6px">' + emisoraTxt(fa.emisoraId) + '</p></div>' +
      '<div style="text-align:right"><h1 style="font-size:22px">Factura N° ' + fa.numero + '</h1><p>' + facBadge(fa) + '</p><p class="small muted">Emitida ' + fmtD(fa.fecha) + '<br>Vence ' + fmtD(fa.vence) + ' · ' + esc(formaPago(fa.formaPago).t) + '</p></div></div>' +
      '<h2>Cliente</h2><dl class="kv"><dt>Razón social</dt><dd>' + esc(c.nombre) + '</dd><dt>RUT</dt><dd>' + esc(c.rut) + '</dd><dt>Orden de compra</dt><dd>' + esc(fa.oc || '—') + '</dd><dt>HES</dt><dd>' + esc(fa.hes || '—') + '</dd></dl>' +
      '<h2>Órdenes de trabajo incluidas (' + ots.length + ')</h2><div class="table-wrap"><table><thead><tr><th>Orden</th><th>Equipo</th><th>Presupuesto</th><th>Entregada</th><th style="text-align:right">Neto presupuesto</th></tr></thead><tbody>' + ots.map(function (o) {
        return '<tr><td class="nowrap"><a href="#/ot/' + o.id + '">' + o.id + '</a></td><td>' + eqName(eq(o.equipoId)) + '</td><td>' + esc(o.cotizacion ? o.cotizacion.numero : '—') + '</td><td>' + fmtD(o.fechas.entregada || o.fechas.cerrada) + '</td><td style="text-align:right" class="nowrap">' + money(o.cotizacion ? neto(o.cotizacion) : 0) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<dl class="kv" style="margin-top:14px"><dt>Neto</dt><dd>' + money(fa.neto) + (jefe && fa.ajusteMotivo ? '<span class="sub">Suma de presupuestos ' + money(fa.netoOriginal) + ' · ajuste: ' + esc(fa.ajusteMotivo) + '</span>' : '') + '</dd><dt>IVA 19 %</dt><dd>' + money(fa.iva) + '</dd><dt>Total</dt><dd><strong>' + money(fa.total) + '</strong></dd>' +
      '<dt>Pagado</dt><dd>' + money(pagado(fa)) + '</dd><dt>Saldo</dt><dd><strong>' + money(s) + '</strong>' + (fa.estado !== 'anulada' && s > 0 && dv > 0 ? ' <span class="badge fa-vencida">Vencida hace ' + dv + ' día' + (dv === 1 ? '' : 's') + '</span>' : '') + '</dd></dl>' +
      '<h2>Pagos</h2>' + (fa.pagos.length ? '<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Medio</th><th>Referencia</th><th style="text-align:right">Monto</th></tr></thead><tbody>' + fa.pagos.map(function (p) { return '<tr><td>' + fmtD(p.fecha) + '</td><td>' + esc(p.medio) + '</td><td>' + esc(p.ref || '—') + '</td><td style="text-align:right">' + money(p.monto) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small">Sin pagos registrados.</p>') +
      (jefe && fa.excepcionDocs ? '<div class="note warn" style="margin-top:14px"><strong>Emitida con excepción por documentos faltantes</strong> (' + esc(fa.excepcionDocs.faltan.join('; ')) + '). Motivo: ' + esc(fa.excepcionDocs.motivo) + ' · ' + esc(user(fa.excepcionDocs.user).nombre) + ', ' + fmtDT(fa.excepcionDocs.fecha) + '</div>' : '') +
      (jefe && fa.factoring ? '<div class="note" style="margin-top:14px"><strong>Cedida a factoring</strong> a ' + esc(fa.factoring.empresa) + ' (RUT ' + esc(fa.factoring.rut) + ') el ' + fmtD(fa.factoring.fecha) + '.</div>' : '') +
      (fa.anulacion ? '<div class="note bad" style="margin-top:14px"><strong>Factura anulada</strong> el ' + fmtD(fa.anulacion.fecha) + (jefe ? '. Motivo: ' + esc(fa.anulacion.motivo) + ' · ' + esc(user(fa.anulacion.user).nombre) : '.') + '</div>' : '') +
      '</article>' + (jefe ? '<aside class="stack no-print">' + accionesFactura(fa) + '</aside>' : '') + '</div>';
  }
  function accionesFactura(fa) {
    var s = saldo(fa), h = '';
    var ffa = function (name, inner) { return '<form class="form" data-form="' + name + '" data-fid="' + fa.id + '">' + inner + '</form>'; };
    if (fa.estado === 'anulada') return '<div class="note">Factura anulada: sin acciones. Sus órdenes quedaron libres para volver a facturarse.</div>';
    if (fa.estado === 'factoring') return '<div class="note">Cedida a factoring: el cobro lo realiza ' + esc(fa.factoring.empresa) + '. No aparece en cuentas por cobrar.</div>';
    if (s > 0) h += '<div class="action-panel"><h2>Registrar pago</h2><p class="small">Saldo pendiente: <strong>' + money(s) + '</strong></p>' + ffa('pago', '<label class="f"><span>Fecha del pago <span class="req">*</span></span>' + fDate('fecha', hoy(), { req: true, noFutura: true }) + '</label><label class="f"><span>Monto <span class="req">*</span></span>' + fMonto('monto', '', ' required') + '<span class="hint">Máximo ' + money(s) + '.</span></label>' +
      '<label class="f"><span>Medio de pago <span class="req">*</span></span><select name="medio" required><option value="">Seleccione…</option>' + C.MEDIOS_PAGO.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></label><label class="f">Referencia<input name="ref" placeholder="N° de transferencia, cheque…"></label><button class="btn btn-p btn-block">Registrar pago</button>') + '</div>';
    else h += '<div class="note ok">Factura pagada en su totalidad.</div>';
    if (s > 0) h += '<details class="panel"><summary class="small" style="font-size:14px">Ceder a factoring</summary>' + ffa('factoring', '<label class="f"><span>Empresa de factoring <span class="req">*</span></span><input name="empresa" required></label><label class="f"><span>RUT <span class="req">*</span></span><input name="rut" required placeholder="76.123.456-0"></label><label class="f"><span>Fecha de cesión <span class="req">*</span></span>' + fDate('fecha', hoy(), { req: true, noFutura: true }) + '</label><button class="btn btn-d btn-block">Ceder factura</button>') + '</details>';
    if (!fa.pagos.length) h += '<details class="panel"><summary class="small" style="font-size:14px">Anular factura</summary>' + ffa('anularFactura', '<p class="small muted">Las órdenes incluidas quedan libres para volver a facturarse. El número no se reutiliza.</p><label class="f"><span>Motivo <span class="req">*</span></span><textarea name="motivo" required style="min-height:60px"></textarea></label><button class="btn btn-bad btn-block">Anular factura</button>') + '</details>';
    else if (s > 0) h += '<p class="small muted">Una factura con pagos registrados no se puede anular.</p>';
    return h;
  }
  function viewFacturar(otId) {
    var o0 = otId && getOT(otId);
    if (o0 && (!UI.fac || UI.fac.desde !== otId)) UI.fac = { desde: otId, emisoraId: o0.emisoraId, clienteId: o0.clienteId, sel: [otId] };
    var F = UI.fac = UI.fac || { emisoraId: '', clienteId: '', sel: [] };
    var lista = F.emisoraId && F.clienteId ? facturables(F.clienteId, F.emisoraId) : [];
    var otras = F.clienteId ? facturables(F.clienteId).filter(function (o) { return o.emisoraId !== F.emisoraId; }) : [];
    var sel = function (name, opts, val) { return '<select name="' + name + '" data-facsel><option value="">Seleccione…</option>' + opts.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === val ? ' selected' : '') + '>' + esc(x[1]) + (x[2] != null ? ' (' + x[2] + ' por facturar)' : '') + '</option>'; }).join('') + '</select>'; };
    var fp0 = lista.filter(function (o) { return F.sel.indexOf(o.id) >= 0; }).map(function (o) { return o.cotizacion.formaPago; }).filter(Boolean)[0] || '30';
    return '<div class="row" style="margin-bottom:10px"><a href="#/facturas" class="small">← Volver a facturas</a></div>' + head('Nueva factura', 'Una factura agrupa una o más órdenes entregadas del mismo cliente y de la misma empresa emisora: nunca una factura repetida por equipo.') +
      '<form class="form" data-form="factura" novalidate><div class="stack" style="gap:18px"><section class="panel"><div class="fgrid">' +
      '<label class="f"><span>Empresa emisora <span class="req">*</span></span>' + sel('emisoraId', DB.emisoras.map(function (e) { return [e.id, e.razon]; }), F.emisoraId) + '</label>' +
      '<label class="f"><span>Cliente <span class="req">*</span></span>' + sel('clienteId', DB.clientes.map(function (c) { return [c.id, c.nombre, facturables(c.id, F.emisoraId || null).length]; }), F.clienteId) + '</label></div></section>' +
      (F.emisoraId && F.clienteId ? '<section class="panel"><div class="panel-head"><h2>Órdenes por facturar</h2><span class="small muted">' + esc(cli(F.clienteId).nombre) + ' exige para facturar: ' + esc((cli(F.clienteId).docsExigidos || []).join(', ') || 'ningún documento') + '</span></div>' +
        (lista.length ? '<div class="table-wrap"><table><thead><tr><th><span class="sr">Incluir</span></th><th>Orden</th><th>Equipo</th><th>Entregada</th><th>Presupuesto</th><th>Documentos</th><th style="text-align:right">Neto</th></tr></thead><tbody>' + lista.map(function (o) {
          var fl = docsFaltan(o);
          return '<tr><td><input type="checkbox" data-facot value="' + o.id + '" aria-label="Incluir ' + o.id + '" data-neto="' + neto(o.cotizacion) + '" data-oc="' + esc(docNum(o, 'OC')) + '" data-hes="' + esc(docNum(o, 'HES')) + '" data-falta="' + esc(fl.map(function (k) { return o.id + ': ' + k; }).join('; ')) + '"' + (F.sel.indexOf(o.id) >= 0 ? ' checked' : '') + '></td>' +
            '<td><a href="#/ot/' + o.id + '">' + o.id + '</a></td><td>' + eqName(eq(o.equipoId)) + '</td><td class="nowrap">' + fmtD(o.fechas.entregada || o.fechas.cerrada) + '</td><td>' + esc(o.cotizacion.numero) + '</td><td>' + (fl.length ? fl.map(function (k) { return '<span class="badge doc-pendiente">Falta ' + k + '</span>'; }).join(' ') : '<span class="badge doc-recibido">Completos</span>') + '</td><td style="text-align:right" class="nowrap">' + money(neto(o.cotizacion)) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="muted">No hay órdenes entregadas con presupuesto aprobado y sin factura para este cliente y esta empresa emisora.</p>') +
        (otras.length ? '<p class="hint" style="margin-top:8px">' + otras.length + ' orden(es) de este cliente corresponden a otra empresa emisora y se facturan por separado.</p>' : '') + '</section>' +
        '<section class="panel" data-faltan hidden><div class="note warn"><strong>Faltan documentos exigidos:</strong> <span data-faltantxt></span>. No se puede facturar sin ellos, salvo excepción autorizada.</div>' +
        '<label class="check" style="margin-top:10px"><input type="checkbox" name="excepcion"> Autorizar excepción y facturar igual</label><label class="f"><span>Motivo de la excepción</span><input name="motivoExcepcion"></label></section>' +
        '<section class="panel"><h2 style="margin-bottom:12px">Datos de la factura</h2><div class="fgrid">' +
        '<label class="f"><span>N° de factura <span class="req">*</span></span><input name="numero" inputmode="numeric" value="' + sigNumero(F.emisoraId) + '"><span class="hint">Único por empresa emisora.</span></label>' +
        '<label class="f"><span>Fecha de emisión <span class="req">*</span></span>' + fDate('fecha', hoy(), { req: true, noFutura: true }) + '</label>' +
        '<label class="f"><span>Forma de pago <span class="req">*</span></span><select name="formaPago">' + C.FORMAS_PAGO.map(function (p) { return '<option value="' + p.k + '" data-dias="' + p.dias + '"' + (p.k === fp0 ? ' selected' : '') + '>' + esc(p.t) + '</option>'; }).join('') + '</select><span class="hint" data-vence></span></label>' +
        '<label class="f"><span>Neto <span class="req">*</span></span>' + fMonto('neto', '', ' data-netoin') + '<span class="hint" data-nsum></span></label>' +
        '<label class="f">Motivo del ajuste del neto<input name="motivoAjuste" placeholder="Obligatorio si el neto difiere de los presupuestos"></label>' +
        '<label class="f">Orden(es) de compra<input name="oc" data-ocin></label><label class="f">HES<input name="hes" data-hesin></label></div>' +
        '<div class="qtot" data-ftot aria-live="polite"></div></section>' +
        '<div class="row"><button class="btn btn-p" type="submit">Emitir factura</button><a class="btn btn-g" href="#/facturas">Cancelar</a></div>' : '<p class="muted">Elija la empresa emisora y el cliente para ver las órdenes por facturar.</p>') +
      '</div></form>';
  }
  // Recalcula neto, IVA, total, vencimiento, OC/HES y documentos faltantes según las órdenes marcadas
  function recalcFactura(form) {
    if (!form.querySelector('[data-ftot]')) return;
    var cks = Array.prototype.filter.call(form.querySelectorAll('[data-facot]'), function (c) { return c.checked; });
    var suma = cks.reduce(function (a, c) { return a + +c.getAttribute('data-neto'); }, 0);
    var uniq = function (attr) { var v = []; cks.forEach(function (c) { (c.getAttribute(attr) || '').split(', ').forEach(function (x) { if (x && v.indexOf(x) < 0) v.push(x); }); }); return v.join(', '); };
    var ni = form.querySelector('[data-netoin]'), oc = form.querySelector('[data-ocin]'), hs = form.querySelector('[data-hesin]');
    if (!ni.hasAttribute('data-touched')) ni.value = suma ? fmtN(suma) : '';
    if (!oc.hasAttribute('data-touched')) oc.value = uniq('data-oc');
    if (!hs.hasAttribute('data-touched')) hs.value = uniq('data-hes');
    form.querySelector('[data-nsum]').textContent = 'Suma de presupuestos aprobados: ' + money(suma) + ' (' + cks.length + ' orden' + (cks.length === 1 ? '' : 'es') + ')';
    var fl = cks.map(function (c) { return c.getAttribute('data-falta'); }).filter(Boolean);
    form.querySelector('[data-faltan]').hidden = !fl.length; form.querySelector('[data-faltantxt]').textContent = fl.join('; ');
    var nt = montoErr(ni.value, '') ? NaN : monto(ni.value), iva = Math.round(nt * IVA);
    form.querySelector('[data-ftot]').innerHTML = isNaN(nt) ? '<span class="bad-txt">Revise el neto</span>' : '<span>Neto ' + money(nt) + '</span><span>IVA ' + money(iva) + '</span><strong>Total ' + money(nt + iva) + '</strong>' + (nt !== suma ? '<span class="bad-txt">El neto difiere de la suma de presupuestos: indique el motivo</span>' : '');
    var fe = form.fecha.value, op = form.formaPago.selectedOptions[0];
    form.querySelector('[data-vence]').textContent = fe && op ? 'Vence el ' + fmtD(new Date(new Date(fe + 'T12:00').getTime() + (+op.getAttribute('data-dias')) * DAY)) : '';
  }

  // ---------- Cuentas por cobrar (jefe)
  function cobranzaListas() {
    UI.fc = UI.fc || { cliente: '', emisora: '', tramo: '' };
    var F = UI.fc;
    var base = porCobrar().filter(function (fa) { return (!F.cliente || fa.clienteId === F.cliente) && (!F.emisora || fa.emisoraId === F.emisora); });
    var list = base.filter(function (fa) { return !F.tramo || tramo(fa) === F.tramo; }).sort(function (a, b) { return diasVencida(b) - diasVencida(a) || a.numero - b.numero; });
    return { F: F, base: base, list: list };
  }
  function viewCobranza() {
    var L = cobranzaListas(), F = L.F, pg = paged(L.list, 'cobranza'), porCli = {};
    L.list.forEach(function (fa) { var x = porCli[fa.clienteId] = porCli[fa.clienteId] || { n: 0, s: 0, v: 0 }; x.n++; x.s += saldo(fa); if (diasVencida(fa) > 0) x.v += saldo(fa); });
    return head('Cuentas por cobrar', 'Facturas con saldo pendiente, sin las anuladas ni las cedidas a factoring. Cada factura aparece una sola vez, aunque incluya varias órdenes.', '<a class="btn btn-o" href="#/facturas">Todas las facturas</a><button class="btn btn-o" data-act="csvcob">Exportar CSV</button>') +
      '<div class="grid" style="--min:170px;margin-bottom:18px">' + TRAMOS.map(function (t) {
        var l = L.base.filter(function (fa) { return tramo(fa) === t[0]; });
        return '<button type="button" class="kpi kpi-btn ' + (t[0] === 'porvencer' ? 'ok' : t[0] === '90+' || t[0] === '61-90' ? 'bad' : 'or') + (F.tramo === t[0] ? ' on' : '') + '" data-tramo="' + t[0] + '" aria-pressed="' + (F.tramo === t[0]) + '"><b>' + money(sumaSaldo(l)) + '</b><span>' + t[1] + ' · ' + l.length + ' factura(s)</span></button>';
      }).join('') + kpi(money(sumaSaldo(L.base)), 'Total por cobrar · ' + L.base.length + ' factura(s)') + '</div>' +
      '<section class="panel" style="margin-bottom:18px"><div class="filters">' + filtroSel('fc', 'cliente', [['', 'Todos los clientes']].concat(DB.clientes.map(function (c) { return [c.id, c.nombre]; })), F.cliente, 'Cliente') +
      filtroSel('fc', 'emisora', [['', 'Todas las empresas emisoras']].concat(DB.emisoras.map(function (e) { return [e.id, e.razon]; })), F.emisora, 'Empresa emisora') +
      filtroSel('fc', 'tramo', [['', 'Todos los tramos']].concat(TRAMOS), F.tramo, 'Tramo de vencimiento') +
      (F.cliente || F.emisora || F.tramo ? '<button class="btn btn-g btn-sm" data-act="clearfc">Limpiar filtros</button>' : '') + '</div>' +
      '<div class="table-wrap"><table><thead><tr><th>N°</th><th>Empresa emisora</th><th>Cliente</th><th>Emisión</th><th>Vencimiento</th><th>Tramo</th><th style="text-align:right">Total</th><th style="text-align:right">Pagado</th><th style="text-align:right">Saldo</th></tr></thead><tbody>' +
      (pg.rows.length ? pg.rows.map(function (fa) {
        return '<tr class="click" data-href="#/factura/' + fa.id + '" tabindex="0"><td><strong>' + fa.numero + '</strong></td><td>' + esc(emisora(fa.emisoraId).razon) + '</td><td>' + esc(cli(fa.clienteId).nombre) + '</td><td class="nowrap">' + fmtD(fa.fecha) + '</td><td class="nowrap">' + venceTxt(fa) + '</td><td class="nowrap">' + tramoTxt(tramo(fa)) + '</td><td style="text-align:right" class="nowrap">' + money(fa.total) + '</td><td style="text-align:right" class="nowrap">' + money(pagado(fa)) + '</td><td style="text-align:right" class="nowrap"><strong>' + money(saldo(fa)) + '</strong></td></tr>';
      }).join('') : '<tr><td colspan="9" class="muted">No hay facturas por cobrar con estos filtros.</td></tr>') +
      '</tbody><tfoot><tr><td colspan="8" style="text-align:right"><strong>Total ' + L.list.length + ' factura(s)</strong></td><td style="text-align:right" class="nowrap"><strong data-totcob>' + money(sumaSaldo(L.list)) + '</strong></td></tr></tfoot></table></div>' + pg.nav + '</section>' +
      '<section class="panel"><h2 style="margin-bottom:12px">Totales por cliente</h2><div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Facturas</th><th style="text-align:right">Vencido</th><th style="text-align:right">Saldo por cobrar</th></tr></thead><tbody>' +
      (Object.keys(porCli).length ? Object.keys(porCli).sort(function (a, b) { return porCli[b].s - porCli[a].s; }).map(function (cid) { var x = porCli[cid]; return '<tr data-totcli="' + cid + '"><td>' + esc(cli(cid).nombre) + '</td><td>' + x.n + '</td><td style="text-align:right">' + money(x.v) + '</td><td style="text-align:right"><strong>' + money(x.s) + '</strong></td></tr>'; }).join('') : '<tr><td colspan="4" class="muted">Sin saldos por cobrar.</td></tr>') + '</tbody></table></div></section>';
  }

  // ---------- Salidas no conformes (jefe)
  function viewNCs() {
    UI.fn = UI.fn || { estado: '', origen: '', tipo: '' };
    var F = UI.fn, all = DB.nc || [];
    var list = all.filter(function (x) { return (!F.estado || (F.estado === 'vencida' ? ncVencida(x) : F.estado === 'pendientes' ? x.estado !== 'cumplida' : x.estado === F.estado)) && (!F.origen || x.origen === F.origen) && (!F.tipo || x.tipo === F.tipo); })
      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
    var pg = paged(list, 'nc'), ab = ncAbiertas();
    return head('Salidas no conformes', 'Registro de no conformidades, acciones correctivas y su verificación (ISO 9001). Una no conformidad solo se marca «Cumplida» con causa raíz, acción, responsable y verificación.', '<a class="btn btn-p" href="#/nc/nueva">Nueva no conformidad</a>') +
      '<div class="grid" style="--min:170px;margin-bottom:18px">' + kpi(ab.filter(function (x) { return x.estado === 'abierta'; }).length, 'Abiertas', 'or') + kpi(ab.filter(function (x) { return x.estado === 'encurso'; }).length, 'En curso') + kpi(ab.filter(ncVencida).length, 'Vencidas (fecha programada pasada)', 'bad') + kpi(all.filter(function (x) { return x.estado === 'cumplida'; }).length, 'Cumplidas', 'ok') + '</div>' +
      '<section class="panel"><div class="filters">' + filtroSel('fn', 'estado', [['', 'Todos los estados'], ['pendientes', 'Abiertas y en curso'], ['vencida', 'Vencidas']].concat(Object.keys(C.NC_ESTADO).map(function (k) { return [k, C.NC_ESTADO[k]]; })), F.estado, 'Estado') +
      filtroSel('fn', 'origen', [['', 'Todos los orígenes']].concat(Object.keys(C.NC_ORIGEN).map(function (k) { return [k, C.NC_ORIGEN[k]]; })), F.origen, 'Origen') +
      filtroSel('fn', 'tipo', [['', 'Todos los tipos']].concat(Object.keys(C.NC_TIPO).map(function (k) { return [k, C.NC_TIPO[k]]; })), F.tipo, 'Tipo') +
      (F.estado || F.origen || F.tipo ? '<button class="btn btn-g btn-sm" data-act="clearfn">Limpiar filtros</button>' : '') + '</div>' +
      '<div class="table-wrap"><table><thead><tr><th>N°</th><th>Detección</th><th>Orden</th><th>Origen y tipo</th><th>Hallazgo</th><th>Responsable</th><th>Programada</th><th>Estado</th></tr></thead><tbody>' +
      (pg.rows.length ? pg.rows.map(function (x) {
        return '<tr class="click" data-href="#/nc/' + x.id + '" tabindex="0"><td class="nowrap"><strong>' + x.id + '</strong></td><td class="nowrap">' + fmtD(x.fecha) + '</td><td class="nowrap">' + (x.otId || '—') + '</td><td>' + esc(C.NC_ORIGEN[x.origen]) + '<span class="sub">' + esc(C.NC_TIPO[x.tipo]) + ' · ' + esc(x.proceso) + '</span></td><td>' + esc(x.hallazgo.length > 90 ? x.hallazgo.slice(0, 88) + '…' : x.hallazgo) + '</td><td>' + (x.responsableId ? esc(user(x.responsableId).nombre) : '<span class="muted">Sin asignar</span>') + '</td><td class="nowrap">' + fmtD(x.fechaProgramada) + '</td><td class="nowrap">' + ncBadge(x) + '</td></tr>';
      }).join('') : '<tr><td colspan="8" class="muted">No hay no conformidades con estos filtros.</td></tr>') + '</tbody></table></div>' + pg.nav + '</section>';
  }
  function viewNC(id, otId) {
    var nueva = id === 'nueva', x = nueva ? null : byId(DB.nc || [], id);
    if (!nueva && !x) return '<div class="empty">No se encontró la no conformidad. <a href="#/nc">Volver</a></div>';
    var v = x || { otId: otId && getOT(otId) ? otId : '', fecha: nowISO(), proceso: '', origen: '', tipo: 'correctiva', hallazgo: '', accionInmediata: '', causaRaiz: '', accion: '', responsableId: otId && getOT(otId) ? getOT(otId).tecnicoId : '', fechaProgramada: null, fechaReal: null, verificacion: '', eficacia: '', estado: 'abierta' };
    var sel = function (name, opts, val, req) { return '<select name="' + name + '"' + (req ? ' required' : '') + '>' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(val || '') ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
    var lbl = function (t, req) { return '<span>' + t + (req ? ' <span class="req">*</span>' : '') + '</span>'; };
    var ots = DB.ots.slice().sort(function (a, b) { return a.id < b.id ? 1 : -1; });
    var internos = DB.users.filter(function (u) { return u.rol === 'jefe' || u.rol === 'tecnico'; });
    return '<div class="row" style="margin-bottom:10px"><a href="#/nc" class="small">← Volver a no conformidades</a></div>' +
      head(nueva ? 'Nueva no conformidad' : x.id, nueva ? 'Registre el hallazgo; la causa raíz, la acción y la verificación pueden completarse después.' : esc(C.NC_ORIGEN[x.origen]) + ' · ' + esc(C.NC_TIPO[x.tipo]) + ' · ' + ncBadge(x)) +
      '<div class="cols"><form class="form panel" data-form="nc" novalidate><input type="hidden" name="id" value="' + (x ? x.id : '') + '">' +
      '<fieldset><legend>Identificación</legend><div class="fgrid">' +
      '<label class="f">' + lbl('Fecha de detección', true) + fDate('fecha', isoDia(v.fecha), { req: true, noFutura: true }) + '</label>' +
      '<label class="f">Orden de trabajo' + sel('otId', [['', 'Sin orden asociada']].concat(ots.map(function (o) { return [o.id, o.id + ' · ' + cli(o.clienteId).nombre]; })), v.otId) + '</label>' +
      '<label class="f">' + lbl('Proceso', true) + sel('proceso', [['', 'Seleccione…']].concat(C.NC_PROCESOS.map(function (p) { return [p, p]; })), v.proceso, true) + '</label>' +
      '<label class="f">' + lbl('Origen', true) + sel('origen', [['', 'Seleccione…']].concat(Object.keys(C.NC_ORIGEN).map(function (k) { return [k, C.NC_ORIGEN[k]]; })), v.origen, true) + '</label>' +
      '<label class="f">' + lbl('Tipo de acción', true) + sel('tipo', Object.keys(C.NC_TIPO).map(function (k) { return [k, C.NC_TIPO[k]]; }), v.tipo, true) + '</label></div></fieldset>' +
      '<fieldset><legend>Hallazgo</legend><div class="fgrid"><label class="f full">' + lbl('Descripción del hallazgo', true) + '<textarea name="hallazgo" required>' + esc(v.hallazgo) + '</textarea></label>' +
      '<label class="f full">Acción inmediata (corrección)<textarea name="accionInmediata" style="min-height:60px">' + esc(v.accionInmediata) + '</textarea></label></div></fieldset>' +
      '<fieldset><legend>Análisis y acción</legend><div class="fgrid"><label class="f full">Causa raíz<textarea name="causaRaiz" style="min-height:60px" placeholder="Por qué ocurrió (5 porqués, Ishikawa…)">' + esc(v.causaRaiz) + '</textarea></label>' +
      '<label class="f full">Acción (correctiva, preventiva o de mejora)<textarea name="accion" style="min-height:60px">' + esc(v.accion) + '</textarea></label>' +
      '<label class="f">Responsable' + sel('responsableId', [['', 'Sin asignar']].concat(internos.map(function (u) { return [u.id, u.nombre + ' · ' + rolName(u.rol)]; })), v.responsableId) + '</label>' +
      '<label class="f">Fecha programada' + fDate('fechaProgramada', isoDia(v.fechaProgramada), {}) + '</label></div></fieldset>' +
      '<fieldset><legend>Verificación</legend><div class="fgrid"><label class="f full">Verificación de la eficacia<textarea name="verificacion" style="min-height:60px" placeholder="Cómo se comprobó que la acción funcionó">' + esc(v.verificacion) + '</textarea></label>' +
      '<label class="f">Fecha real de cierre' + fDate('fechaReal', isoDia(v.fechaReal), { noFutura: true }) + '</label>' +
      '<label class="f">Eficacia' + sel('eficacia', [['', 'Sin evaluar'], ['eficaz', 'Eficaz'], ['noeficaz', 'No eficaz']], v.eficacia) + '</label>' +
      '<label class="f">' + lbl('Estado', true) + sel('estado', Object.keys(C.NC_ESTADO).map(function (k) { return [k, C.NC_ESTADO[k]]; }), v.estado, true) + '<span class="hint">«Cumplida» exige causa raíz, acción, responsable y verificación.</span></label></div></fieldset>' +
      '<div class="row"><button class="btn btn-p">' + (nueva ? 'Registrar no conformidad' : 'Guardar cambios') + '</button><a class="btn btn-g" href="#/nc">Cancelar</a></div></form>' +
      '<aside class="stack">' + (v.otId && getOT(v.otId) ? '<section class="panel"><h2 style="font-size:16px;margin-bottom:8px">Orden asociada</h2><p><a href="#/ot/' + v.otId + '">' + v.otId + '</a> · ' + esc(cli(getOT(v.otId).clienteId).nombre) + '<br><span class="small muted">' + eqName(eq(getOT(v.otId).equipoId)) + '</span></p></section>' : '') +
      (x ? '<section class="panel"><h2 style="font-size:16px;margin-bottom:10px">Historial</h2><ul class="timeline">' + x.historial.slice().reverse().map(function (h) { return '<li><span class="d or"></span><div><strong>' + esc(h.accion) + '</strong><br><span class="small">' + esc(h.detalle) + '</span><div class="when">' + esc(user(h.user).nombre) + ' · ' + fmtDT(h.fecha) + '</div></div></li>'; }).join('') + '</ul></section>' : '') + '</aside></div>';
  }

  function viewCatalogo() {
    var ed = UI.editCat ? byId(DB.catalogo, UI.editCat) : null, v = ed || { moneda: 'CLP' };
    var q = normTxt(UI.catq || ''), list = DB.catalogo.filter(function (k) { return !q || normTxt(k.codigo + ' ' + k.desc + ' ' + k.tipoEquipo).indexOf(q) >= 0; })
      .sort(function (a, b) { return a.codigo.localeCompare(b.codigo); });
    var pg = paged(list, 'catalogo');
    return head('Catálogo de trabajos', 'Trabajos tipo con precio neto en UF o en pesos, por tipo de equipo y rango de potencia. Se sugieren al preparar un presupuesto.') +
      '<div class="cols"><section class="panel"><form class="filters" data-catform><label class="sr" for="catq">Buscar</label><input id="catq" name="q" placeholder="Buscar por código, trabajo o tipo de equipo" value="' + esc(UI.catq || '') + '" style="flex:1 1 280px"><button class="btn btn-o btn-sm">Buscar</button>' + (UI.catq ? '<button type="button" class="btn btn-g btn-sm" data-act="catclear">Limpiar</button>' : '') + '</form>' +
      '<p class="small muted" style="margin:8px 0">' + list.length + ' trabajo(s)</p>' +
      '<div class="table-wrap"><table><thead><tr><th>Código</th><th>Trabajo</th><th>Tipo de equipo</th><th>Potencia</th><th>Precio neto</th><th><span class="sr">Acciones</span></th></tr></thead><tbody>' + pg.rows.map(function (k) {
        return '<tr><td class="nowrap"><strong>' + esc(k.codigo) + '</strong></td><td>' + esc(k.desc) + '</td><td>' + esc(k.tipoEquipo || 'Cualquiera') + '</td><td class="small nowrap">' + (k.potMin == null ? 'Cualquiera' : fmtDec(k.potMin) + '–' + fmtDec(k.potMax) + ' kW<br><span class="muted">' + fmtDec(Math.round(k.potMin / HP_KW)) + '–' + fmtDec(Math.round(k.potMax / HP_KW)) + ' HP</span>') + '</td><td class="nowrap">' + fmtMon(k.precio, k.moneda) + '</td><td><button type="button" class="btn btn-o btn-sm" data-act="editcat" data-kid="' + k.id + '">Editar</button></td></tr>';
      }).join('') + (list.length ? '' : '<tr><td colspan="6" class="muted">Sin resultados.</td></tr>') + '</tbody></table></div>' + pg.nav + '</section>' +
      '<aside class="panel"><h2 style="margin-bottom:12px">' + (ed ? 'Editar trabajo' : 'Agregar trabajo') + '</h2><form class="form" data-form="catalogo" novalidate><input type="hidden" name="id" value="' + esc(v.id || '') + '">' +
      '<label class="f"><span>Código <span class="req">*</span></span><input name="codigo" value="' + esc(v.codigo || '') + '"></label>' +
      '<label class="f"><span>Descripción <span class="req">*</span></span><input name="desc" value="' + esc(v.desc || '') + '"></label>' +
      '<label class="f">Tipo de equipo' + selMaestro('tipoEquipo', 'tipos', v.tipoEquipo || '', 'Cualquier equipo') + '</label>' +
      '<div class="fgrid" style="grid-template-columns:1fr 1fr 90px;gap:8px"><label class="f">Potencia desde<input name="potMin" inputmode="decimal" value="' + (v.potMin != null ? fmtDec(v.potMin) : '') + '"></label><label class="f">hasta<input name="potMax" inputmode="decimal" value="' + (v.potMax != null ? fmtDec(v.potMax) : '') + '"></label><label class="f">Unidad<select name="unidad"><option>kW</option><option>HP</option></select></label></div>' +
      '<span class="hint">Grupo según potencia. Si la ingresa en HP se guarda en kW (1 HP = 0,7457 kW). Vacío = cualquier potencia.</span>' +
      '<div class="fgrid" style="grid-template-columns:120px 1fr;gap:8px"><label class="f">Moneda<select name="moneda"><option value="CLP"' + (v.moneda === 'CLP' ? ' selected' : '') + '>Pesos</option><option value="UF"' + (v.moneda === 'UF' ? ' selected' : '') + '>UF</option></select></label><label class="f"><span>Precio neto <span class="req">*</span></span><input name="precio" inputmode="decimal" value="' + (v.precio != null ? (v.moneda === 'UF' ? fmtDec(v.precio) : fmtN(v.precio)) : '') + '"></label></div>' +
      '<div class="row"><button class="btn btn-p">Guardar</button>' + (ed ? '<button type="button" class="btn btn-g" data-act="editcat" data-kid="">Cancelar edición</button>' : '') + '</div></form></aside></div>';
  }
  function tabDocs(o) {
    var ex = cli(o.clienteId).docsExigidos || [];
    var fa = o.facturaId && byId(DB.facturas || [], o.facturaId), bloq = fa && fa.estado !== 'anulada';
    var puede = !bloq && (ME.rol === 'jefe' || (isCli() && o.clienteId === ME.clienteId));
    var rows = C.DOCS.map(function (d) {
      var x = o.docs[d.k] || { estado: 'pendiente' };
      return '<tr><td><strong>' + d.k + '</strong><span class="sub">' + esc(d.t) + '</span></td><td>' + (ex.indexOf(d.k) >= 0 ? '<strong>Sí</strong>' : '<span class="muted">No</span>') + '</td><td>' + docBadge(x.estado) + (x.obs ? '<span class="sub">' + esc(x.obs) + '</span>' : '') + '</td><td>' + esc(x.numero || '—') + '</td><td>' + fmtD(x.fecha) + '</td><td>' + esc(x.archivo || '—') + '</td></tr>';
    }).join('');
    return '<div class="stack"><p class="muted small">Documentos del cliente asociados a esta orden. ' + (ex.length ? esc(cli(o.clienteId).nombre) + ' exige <strong>' + ex.join(' y ') + '</strong> para facturar.' : 'Este cliente no exige documentos para facturar.') + ' Actualizar un documento no cambia la etapa de la orden.</p>' +
      '<div class="table-wrap"><table><thead><tr><th>Documento</th><th>Exigido para facturar</th><th>Estado</th><th>N°</th><th>Fecha</th><th>Archivo</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (bloq ? '<div class="note">Orden facturada en la factura N° ' + esc(fa.numero) + ': sus documentos ya no se modifican.</div>' : '') +
      (puede ? '<section><h3 style="margin-bottom:8px">Registrar o actualizar un documento</h3>' + fForm('doc', o, '<div class="fgrid">' +
        '<label class="f"><span>Documento <span class="req">*</span></span><select name="doc" required>' + C.DOCS.map(function (d) { return '<option value="' + d.k + '">' + d.k + ' · ' + esc(d.t) + '</option>'; }).join('') + '</select></label>' +
        '<label class="f"><span>Estado <span class="req">*</span></span><select name="estado" required>' + Object.keys(C.DOC_EST).filter(function (k) { return !isCli() || k !== 'noaplica'; }).map(function (k) { return '<option value="' + k + '"' + (k === 'recibido' ? ' selected' : '') + '>' + C.DOC_EST[k] + '</option>'; }).join('') + '</select></label>' +
        '<label class="f">Número<input name="numero"></label><label class="f">Fecha del documento' + fDate('fecha', hoy(), { noFutura: true }) + '</label>' +
        '<label class="f">Archivo adjunto (opcional)<input type="file" name="archivo" accept="image/*,.pdf"></label>' +
        (isCli() ? '' : '<label class="f">Observación<input name="obs" placeholder="Obligatoria si marca «No aplica» un documento exigido"></label>') +
        '</div><div class="row"><button class="btn btn-d">Guardar documento</button></div>') + '</section>' : '') + '</div>';
  }
  function tabEntrega(o) {
    var h = '<div class="stack">' + (isCli() ? '' : '<section><h3 style="margin-bottom:8px">Control de calidad</h3>') + (isCli() ? '' : o.qa ? '<dl class="kv"><dt>Resultado</dt><dd>' + (o.qa.resultado === 'aprobado' ? 'Aprobado' : 'Devuelto al técnico') + '</dd><dt>Observaciones</dt><dd>' + esc(o.qa.obs) + '</dd><dt>Revisó</dt><dd>' + esc(user(o.qa.user).nombre) + ' · ' + fmtDT(o.qa.fecha) + '</dd></dl>' : '<p class="muted small">Pendiente.</p>') + (isCli() ? '' : '</section>');
    h += '<section><h3 style="margin-bottom:8px">Entrega</h3>' + (o.despacho ? '<dl class="kv"><dt>Modalidad</dt><dd>' + (o.despacho.tipo === 'retiro' ? 'Retiro en taller' : 'Despacho') + '</dd><dt>Dirección</dt><dd>' + esc(o.despacho.direccion) + '</dd><dt>Fecha acordada</dt><dd>' + fmtD(o.despacho.fechaPropuesta) + '</dd><dt>Contacto</dt><dd>' + esc(o.despacho.contacto || '—') + '</dd><dt>Guía de despacho</dt><dd>' + esc(o.despacho.guia || '—') + '</dd><dt>Transportista</dt><dd>' + esc(o.despacho.transportista || '—') + '</dd><dt>Entregado</dt><dd>' + fmtD(o.despacho.fechaEntrega) + '</dd></dl>' : '<p class="muted small">Aún no coordinada.</p>') + '</section>';
    if (!isCli()) { var ncs = ncDe(o); h += '<section><div class="panel-head" style="margin-bottom:8px"><h3>No conformidades</h3>' + (ME.rol === 'jefe' ? '<a class="btn btn-o btn-sm" href="#/nc/nueva/' + o.id + '">Registrar no conformidad</a>' : '') + '</div>' + (ncs.length ? '<ul class="stack" style="gap:6px;list-style:none;padding:0">' + ncs.map(function (x) { return '<li>' + (ME.rol === 'jefe' ? '<a href="#/nc/' + x.id + '"><strong>' + x.id + '</strong></a>' : '<strong>' + x.id + '</strong>') + ' · ' + ncBadge(x) + ' · ' + esc(x.hallazgo) + '</li>'; }).join('') + '</ul>' : '<p class="muted small">Sin no conformidades registradas.</p>') + '</section>'; }
    h += '<section><h3 style="margin-bottom:8px">Cierre y garantía</h3>' + (o.estado === 'cerrada' ? '<dl class="kv"><dt>Cerrada</dt><dd>' + fmtD(o.fechas.cerrada) + '</dd><dt>Garantía hasta</dt><dd>' + fmtD(o.garantiaHasta) + '</dd><dt>Evaluación</dt><dd>' + (o.evaluacion && o.evaluacion.nota ? o.evaluacion.nota + '/5' + (o.evaluacion.comentario ? ' · «' + esc(o.evaluacion.comentario) + '»' : '') : '—') + '</dd></dl>' : '<p class="muted small">Pendiente.</p>') + '</section></div>';
    return h;
  }
  function tabMsgs(o) {
    var ms = o.mensajes.filter(function (m) { return ME.rol !== 'cliente' || !m.interno; });
    return '<div class="stack"><div class="msgs" aria-live="polite">' + (ms.length ? ms.map(function (m) { var u = user(m.user); return '<div class="msg ' + (m.user === ME.id ? 'me' : '') + (m.interno ? ' int' : '') + '"><div class="who">' + esc(u.nombre) + ' · ' + esc(u.rol === 'cliente' ? cli(u.clienteId).nombre : rolName(u.rol)) + ' · ' + fmtDT(m.fecha) + (m.interno ? ' · <strong>Nota interna</strong>' : '') + '</div>' + esc(m.texto) + '</div>'; }).join('') : '<p class="muted small">Sin mensajes. Use este espacio para coordinar sin salir del sistema.</p>') + '</div>' +
      fForm('mensaje', o, '<label class="f">Mensaje<textarea name="texto" required style="min-height:70px"></textarea></label><div class="row" style="justify-content:space-between">' + (ME.rol !== 'cliente' ? '<label class="check"><input type="checkbox" name="interno"> Nota interna (el cliente no la ve)</label>' : '<span class="hint">Lo verán operaciones y el técnico asignado.</span>') + '<button class="btn btn-d">Enviar</button></div>') + '</div>';
  }
  function tabHist(o) {
    return '<p class="muted small" style="margin-bottom:14px">Registro inalterable de cada acción sobre esta orden: quién, qué y cuándo.</p><ul class="timeline">' + o.historial.slice().reverse().map(function (h) {
      var u = user(h.user);
      return '<li><span class="d ' + (u.rol === 'cliente' ? 'or' : '') + '"></span><div><strong>' + esc(h.accion) + '</strong>' + (h.detalle ? '<br><span class="small">' + esc(h.detalle) + '</span>' : '') + '<div class="when">' + esc(u.nombre) + ' (' + esc(u.rol === 'cliente' ? 'cliente' : rolName(u.rol).toLowerCase()) + ') · ' + fmtDT(h.fecha) + '</div></div></li>';
    }).join('') + '</ul>';
  }

  // ---------- Informe técnico
  function viewReport(id) {
    var o = getOT(id);
    if (!o || !canSee(o)) return '<div class="empty">Sin acceso.</div>';
    var e = eq(o.equipoId), c = cli(o.clienteId);
    var med = function (et) { return o.mediciones.filter(function (m) { return m.etapa === et; }); };
    var ini = med('Inicial'), fin = med('Final');
    var params = []; o.mediciones.forEach(function (m) { if (params.indexOf(m.param) < 0) params.push(m.param); });
    var hs = o.horas.reduce(function (a, x) { return a + x.horas; }, 0);
    return '<div class="row no-print" style="justify-content:space-between;margin-bottom:14px"><a href="#/ot/' + o.id + '" class="small">← Volver a la orden</a><button class="btn btn-p" data-act="print">Imprimir o guardar PDF</button></div>' +
      '<article class="report"><div class="head"><div><div class="row" style="gap:10px"><span class="brand-mark">' + GEAR + '</span><strong class="report-logo">SERTEACOM</strong></div><p class="small muted" style="margin-top:6px">' + emisoraTxt(o.emisoraId) + '<br>ISO 9001 · ISO 14001 · ISO 45001</p></div>' +
      '<div style="text-align:right"><h1 style="font-size:22px">Informe técnico</h1><p><strong>' + o.id + '</strong></p><p class="small muted">Emitido ' + fmtD(o.qa ? o.qa.fecha : nowISO()) + (o.qa ? '' : ' · BORRADOR') + '</p></div></div>' +
      '<h2>Identificación</h2><dl class="kv"><dt>Cliente</dt><dd>' + esc(c.nombre) + ' · RUT ' + esc(c.rut) + '</dd><dt>Orden de compra</dt><dd>' + esc(docNum(o, 'OC') || '—') + '</dd><dt>Servicio</dt><dd>' + esc(svc(o.servicio)) + ' · ' + (o.modalidad === 'taller' ? 'En taller' : 'En terreno') + '</dd><dt>Equipo</dt><dd>' + eqName(e) + '</dd><dt>Serie / TAG</dt><dd>' + esc(e.serie) + ' / ' + esc(e.tag) + '</dd><dt>Potencia / tensión</dt><dd>' + esc(e.potencia + ' / ' + e.tension) + '</dd><dt>Fechas</dt><dd>Solicitud ' + fmtD(o.creada) + (o.fechas.diagnostico ? ' · Recepción ' + fmtD(o.fechas.diagnostico) : '') + (o.fechas.revision ? ' · Término ' + fmtD(o.fechas.revision) : '') + '</dd></dl>' +
      '<h2>Falla informada</h2><p>' + esc(o.falla) + '</p>' +
      (o.diagnostico ? '<h2>Diagnóstico</h2><dl class="kv"><dt>Hallazgos</dt><dd>' + esc(o.diagnostico.texto) + '</dd><dt>Causa probable</dt><dd>' + esc(o.diagnostico.causa || '—') + '</dd><dt>Trabajo recomendado</dt><dd>' + esc(o.diagnostico.recomendacion || '—') + '</dd></dl>' : '') +
      '<h2>Trabajos realizados</h2><ul class="chk" style="padding-left:18px">' + o.checklist.filter(function (x) { return x.ok; }).map(function (x) { return '<li>' + esc(x.item) + '</li>'; }).join('') + '</ul>' +
      (params.length ? '<h2>Mediciones</h2><table><thead><tr><th>Parámetro</th><th>Inicial</th><th>Final</th></tr></thead><tbody>' + params.map(function (p) {
        var a = ini.filter(function (m) { return m.param === p; }).pop(), b = fin.filter(function (m) { return m.param === p; }).pop();
        return '<tr><td>' + esc(p) + '</td><td>' + (a ? esc(a.valor + ' ' + a.unidad) : '—') + '</td><td><strong>' + (b ? esc(b.valor + ' ' + b.unidad) : '—') + '</strong></td></tr>';
      }).join('') + '</tbody></table>' : '') +
      '<h2>Repuestos utilizados</h2>' + (o.repuestos.filter(function (x) { return x.tipo === 'usado'; }).length ? '<table><thead><tr><th>Repuesto</th><th>Cantidad</th></tr></thead><tbody>' + o.repuestos.filter(function (x) { return x.tipo === 'usado'; }).map(function (x) { return '<tr><td>' + esc(x.desc) + '</td><td>' + x.cant + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">—</p>') +
      '<h2>Registro fotográfico</h2>' + (o.fotos.length ? '<div class="thumbs">' + o.fotos.map(function (f) { return '<figure>' + (f.data ? '<img src="' + f.data + '" alt="' + esc(f.nombre) + '">' : '<span class="noimg">Foto</span>') + '<figcaption>' + esc(f.nombre) + '</figcaption></figure>'; }).join('') + '</div>' : '<p class="muted">—</p>') +
      (isCli() ? '<h2>Garantía</h2><dl class="kv">' : '<h2>Control de calidad y garantía</h2><dl class="kv"><dt>Control de calidad</dt><dd>' + (o.qa ? (o.qa.resultado === 'aprobado' ? 'Aprobado' : 'Con observaciones') + ' · ' + esc(o.qa.obs) : 'Pendiente') + '</dd>') + '<dt>Horas hombre</dt><dd>' + hs + ' h</dd><dt>Garantía</dt><dd>' + ((o.cotizacion && o.cotizacion.garantiaMeses) || 6) + ' meses' + (o.garantiaHasta ? ' · hasta ' + fmtD(o.garantiaHasta) : ' desde la entrega') + '</dd></dl>' +
      '<div class="sign"><div>' + esc(user(o.tecnicoId).nombre) + '<br><span class="muted">Técnico responsable</span></div><div>' + esc(o.qa ? user(o.qa.user).nombre : '') + '<br><span class="muted">Jefe de operaciones' + (isCli() ? '' : ' · Control de calidad') + '</span></div></div></article>';
  }

  // ---------- Equipos
  function viewEquipos() {
    var list = DB.equipos.filter(function (e) {
      if (ME.rol === 'cliente') return e.clienteId === ME.clienteId;
      if (ME.rol === 'tecnico') return DB.ots.some(function (o) { return o.equipoId === e.id && o.tecnicoId === ME.id; });
      return true;
    }), pge;
    return head(ME.rol === 'cliente' ? 'Mis equipos' : 'Equipos', 'Historial de cada activo: todas sus órdenes, mediciones y garantías.') +
      '<section class="panel"><div class="table-wrap"><table><thead><tr><th>Equipo</th><th>Serie / TAG</th>' + (ME.rol !== 'cliente' ? '<th>Cliente</th>' : '') + '<th>Ubicación</th><th>Órdenes</th><th>Último servicio</th><th>Garantía</th></tr></thead><tbody>' + (pge = paged(list, 'equipos')).rows.map(function (e) {
        var os = DB.ots.filter(function (o) { return o.equipoId === e.id; }).sort(function (a, b) { return a.creada < b.creada ? 1 : -1; });
        var g = os.filter(function (o) { return o.garantiaHasta && new Date(o.garantiaHasta) > new Date(); })[0];
        return '<tr class="click" data-href="#/equipo/' + e.id + '" tabindex="0"><td><strong>' + eqName(e) + '</strong><span class="sub">' + esc(e.potencia) + ' · ' + esc(e.tension) + '</span></td><td>' + esc(e.serie) + '<span class="sub">' + esc(e.tag) + '</span></td>' + (ME.rol !== 'cliente' ? '<td>' + esc(cli(e.clienteId).nombre) + '</td>' : '') + '<td>' + esc(e.ubicacion) + '</td><td>' + os.length + '</td><td>' + (os[0] ? badge(os[0].estado) + '<span class="sub">' + fmtD(os[0].creada) + '</span>' : '—') + '</td><td>' + (g ? '<span class="sla sla-ok"><i></i>Hasta ' + fmtD(g.garantiaHasta) + '</span>' : '<span class="muted">—</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + pge.nav + '</section>';
  }
  function viewEquipo(id) {
    var e = eq(id);
    if (!e.id || (ME.rol === 'cliente' && e.clienteId !== ME.clienteId)) return '<div class="empty">Sin acceso.</div>';
    var os = DB.ots.filter(function (o) { return o.equipoId === id && canSee(o); });
    var meds = []; os.forEach(function (o) { o.mediciones.forEach(function (m) { if (ME.rol !== 'cliente' || m.etapa === 'Final') meds.push([o, m]); }); });
    meds.sort(function (a, b) { return a[1].fecha < b[1].fecha ? 1 : -1; });
    return '<div class="row" style="margin-bottom:10px"><a href="#/equipos" class="small">← Volver a equipos</a></div>' + head(eqName(e), esc(cli(e.clienteId).nombre) + ' · Serie ' + esc(serieTxt(e)) + ' · TAG ' + esc(tagTxt(e)), (ME.rol !== 'cliente' ? '<a class="btn btn-o" href="#/etiqueta/' + e.id + '">Imprimir etiqueta QR</a>' : '') + (ME.rol !== 'tecnico' ? '<a class="btn btn-p" href="#/nueva">Solicitar servicio</a>' : '')) +
      '<div class="cols"><div class="stack"><section class="panel"><h2 style="margin-bottom:12px">Órdenes de este equipo</h2>' + otTable(os) + '</section>' +
      '<section class="panel"><h2 style="margin-bottom:12px">Historial de mediciones</h2>' + (meds.length ? '<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Orden</th><th>Parámetro</th><th>Etapa</th><th>Valor</th></tr></thead><tbody>' + meds.map(function (x) { return '<tr><td>' + fmtD(x[1].fecha) + '</td><td><a href="#/ot/' + x[0].id + '">' + x[0].id + '</a></td><td>' + esc(x[1].param) + '</td><td>' + esc(x[1].etapa) + '</td><td><strong>' + esc(x[1].valor) + '</strong> ' + esc(x[1].unidad) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small">Sin mediciones registradas.</p>') + '</section></div>' +
      '<aside class="panel"><h2 style="margin-bottom:12px">Ficha del equipo</h2><dl class="kv" style="grid-template-columns:110px 1fr"><dt>Tipo</dt><dd>' + esc(e.tipo) + '</dd><dt>Marca</dt><dd>' + esc(e.marca) + '</dd><dt>Modelo</dt><dd>' + esc(e.modelo) + '</dd><dt>Serie</dt><dd>' + esc(serieTxt(e)) + '</dd><dt>Potencia</dt><dd>' + esc(e.potencia) + '</dd><dt>Tensión</dt><dd>' + esc(e.tension) + '</dd><dt>TAG cliente</dt><dd>' + esc(e.tag || '—') + '</dd>' + (e.tagInterno ? '<dt>TAG interno</dt><dd>' + esc(e.tagInterno) + '</dd>' : '') + '<dt>Planta</dt><dd>' + esc((planta(e.clienteId, e.plantaId) || {}).nombre || '—') + '</dd><dt>Ubicación</dt><dd>' + esc(e.ubicacion) + '</dd><dt>Intervenciones</dt><dd>' + os.length + '</dd></dl></aside></div>';
  }

  // ---------- Recepción en taller (jefe)
  // Informe de salida (separado del informe técnico): resultado, pruebas, checklist, garantía y despacho
  function salidaOk(o) { return !!o && (stIdx(o) >= 7 || (!isCli() && (stIdx(o) >= 6 || !!o.resultado))) && C.FLOW.indexOf(o.estado) >= 0; }
  function viewSalida(id) {
    var o = getOT(id);
    if (!o || !canSee(o)) return '<div class="empty">Sin acceso. <a href="#/">Volver</a></div>';
    if (!salidaOk(o)) return '<div class="empty">El informe de salida estará disponible cuando el equipo esté listo para entrega. <a href="#/ot/' + o.id + '">Volver a la orden</a></div>';
    var e = eq(o.equipoId), c = cli(o.clienteId), d = o.despacho, pl = planta(o.clienteId, o.plantaId);
    var fin = o.mediciones.filter(function (m) { return m.etapa === 'Final'; });
    var res = o.resultado ? RESULTADOS[o.resultado] : 'Reparado';
    var estadoFinal = o.resultado === 'baja' ? 'Sin reparación posible: se devuelve al cliente para su disposición.' : o.resultado === 'devuelto' ? 'Se devuelve en el mismo estado en que ingresó, sin intervención.' : 'Reparado y probado; apto para operar.';
    var meses = (o.cotizacion && o.cotizacion.garantiaMeses) || 6;
    return '<div class="row no-print" style="justify-content:space-between;margin-bottom:14px"><a href="#/ot/' + o.id + '" class="small">← Volver a la orden</a><button class="btn btn-p" data-act="print">Imprimir o guardar PDF</button></div>' +
      '<article class="report"><div class="head"><div><div class="row" style="gap:10px"><span class="brand-mark">' + GEAR + '</span><strong class="report-logo">SERTEACOM</strong></div><p class="small muted" style="margin-top:6px">' + emisoraTxt(o.emisoraId) + '</p></div>' +
      '<div style="text-align:right"><h1 style="font-size:22px">Informe de salida</h1><p><strong>' + o.id + '</strong></p><p class="small muted">Emitido ' + fmtD(o.fechas.despacho || nowISO()) + '</p></div></div>' +
      '<h2>Identificación</h2><dl class="kv"><dt>Cliente</dt><dd>' + esc(c.nombre) + ' · RUT ' + esc(c.rut) + '</dd><dt>Planta</dt><dd>' + esc(pl ? pl.nombre : '—') + '</dd><dt>Equipo</dt><dd>' + eqName(e) + '</dd><dt>Serie / TAG</dt><dd>' + esc(serieTxt(e)) + ' / ' + esc(tagTxt(e)) + '</dd><dt>Servicio</dt><dd>' + esc(svc(o.servicio)) + '</dd><dt>Orden de compra</dt><dd>' + esc(docNum(o, 'OC') || '—') + '</dd>' + (o.garantiaDe ? '<dt>Garantía de</dt><dd>Orden ' + esc(o.garantiaDe) + '</dd>' : '') + '</dl>' +
      '<h2>Resultado</h2><dl class="kv"><dt>Resultado</dt><dd><strong>' + esc(res) + '</strong></dd>' + (o.resultado ? '<dt>Motivo</dt><dd>' + esc(o.resultadoMotivo) + '</dd>' : '') + '<dt>Estado final del equipo</dt><dd>' + estadoFinal + '</dd>' +
      (o.qa && o.qa.resultado === 'aprobado' && !o.resultado ? '<dt>Control de calidad</dt><dd>Aprobado el ' + fmtD(o.qa.fecha) + '</dd>' : '') + '</dl>' +
      (o.resultado ? '' : '<h2>Pruebas de salida</h2>' + (fin.length ? '<table><thead><tr><th>Parámetro</th><th>Valor final</th><th>Fecha</th></tr></thead><tbody>' + fin.map(function (m) { return '<tr><td>' + esc(m.param) + '</td><td><strong>' + esc(m.valor + ' ' + m.unidad) + '</strong></td><td>' + fmtD(m.fecha) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Sin mediciones finales registradas.</p>') +
        '<h2>Checklist de salida</h2><ul style="padding-left:18px">' + o.checklist.map(function (x) { return '<li>' + (x.ok ? '✓ ' : '✗ ') + esc(x.item) + (x.ok ? '' : ' <span class="muted">(no aplica o pendiente)</span>') + '</li>'; }).join('') + '</ul>') +
      '<h2>Garantía</h2><p>' + (o.resultado ? 'Sin garantía: el equipo no fue reparado.' : meses + ' meses' + (o.garantiaHasta ? ', vigente hasta el ' + fmtD(o.garantiaHasta) : ' desde la recepción conforme') + '.') + '</p>' +
      '<h2>Despacho de salida</h2>' + (d ? '<dl class="kv"><dt>Modalidad</dt><dd>' + (d.tipo === 'retiro' ? 'Retiro en taller' : 'Despacho') + '</dd><dt>Dirección</dt><dd>' + esc(d.direccion) + '</dd><dt>Fecha acordada</dt><dd>' + fmtD(d.fechaPropuesta) + '</dd><dt>Guía de despacho de salida</dt><dd>' + esc(d.guia || '—') + '</dd><dt>Transportista</dt><dd>' + esc(d.transportista || '—') + '</dd><dt>Entregado</dt><dd>' + fmtD(d.fechaEntrega) + '</dd></dl>' : '<p class="muted">Pendiente de coordinación con el cliente.</p>') +
      '<div class="sign"><div>' + esc(user(jefes()[0]).nombre) + '<br><span class="muted">Jefe de operaciones · ' + esc(emisora(o.emisoraId).razon) + '</span></div><div><br><span class="muted">Recibe conforme (nombre, firma y fecha)</span></div></div></article>';
  }
  function viewRecepcion() {
    var eqs = DB.equipos.map(function (e) { return '<option value="' + e.id + '" data-cli="' + e.clienteId + '" data-planta="' + (e.plantaId || '') + '" hidden>' + eqName(e) + ' · ' + esc(e.sinSerie ? 'Sin serie' : 'Serie ' + e.serie) + ' · TAG ' + esc(tagTxt(e)) + '</option>'; }).join('');
    return head('Recepción en taller', 'Equipos que llegan físicamente sin solicitud previa. Se registra la guía de despacho de ingreso y la orden queda visible para el cliente en su portal.') +
      '<form class="form panel" data-form="recepcionTaller" style="max-width:980px">' +
      '<fieldset><legend>Guía de despacho de ingreso</legend><div class="fgrid">' +
      '<label class="f"><span>N° de guía de despacho <span class="req">*</span></span><input name="guia" required autocomplete="off"></label>' +
      '<label class="f"><span>Fecha de ingreso <span class="req">*</span></span>' + fDate('fechaIngreso', hoy(), { req: true, noFutura: true }) + '</label>' +
      '<label class="f">Foto de la guía<input type="file" name="fotoGuia" accept="image/*" capture="environment" data-thumb></label>' +
      '<div class="stack" style="gap:6px;align-self:end"><label class="check"><input type="checkbox" name="yaEnTaller"> El equipo ya estaba en taller</label></div></div></fieldset>' +
      clientePlantaFields() +
      '<fieldset><legend>Equipo</legend><div class="fgrid"><label class="f full"><span>Equipo <span class="req">*</span></span><select name="equipoId" required data-pickeq><option value="">Seleccione…</option>' + eqs + '<option value="nuevo">+ Registrar un equipo nuevo</option></select><span class="hint">Se muestran los equipos del cliente elegido.</span></label></div>' +
      '<div class="fgrid" data-neweq hidden style="margin-top:14px"><label class="f"><span>Tipo de equipo <span class="req">*</span></span>' + selMaestro('eTipo', 'tipos', '', 'Seleccione…') + '</label>' +
      '<label class="f">Marca' + selMaestro('eMarca', 'marcas', '', 'Sin indicar') + '</label><label class="f">Modelo<input name="eModelo"></label>' +
      '<div class="full"><span class="flabel">¿Tiene número de serie legible? <span class="req">*</span></span><div class="radio-cards"><label><input type="radio" name="tieneSerie" value="si" checked data-tieneserie><span><strong>Sí</strong><br><span class="hint">Se registra el número de la placa.</span></span></label><label><input type="radio" name="tieneSerie" value="no" data-tieneserie><span><strong>No</strong><br><span class="hint">Se genera un TAG interno SRT-AAAA-NNNNN y una etiqueta con código QR.</span></span></label></div></div>' +
      '<label class="f" data-serieinput><span>N° de serie <span class="req">*</span></span><input name="eSerie"></label><label class="f">Potencia<input name="ePot" placeholder="Ej.: 45 kW o 60 HP"></label><label class="f">Tensión<input name="eTen" placeholder="Ej.: 380 V"></label><label class="f">TAG del cliente<input name="eTag"></label><label class="f">Ubicación<input name="eUbi"></label></div></fieldset>' + garantiaFields() +
      '<fieldset><legend>Trabajo</legend><div class="fgrid"><label class="f"><span>Servicio <span class="req">*</span></span><select name="servicio" required><option value="">Seleccione…</option>' + C.SERVICIOS.map(function (s) { return '<option value="' + s.k + '">' + s.t + '</option>'; }).join('') + '</select></label>' +
      '<label class="f"><span>Criticidad <span class="req">*</span></span><select name="prioridad" required>' + critOpts() + '</select></label>' +
      '<label class="f">Técnico<select name="tecnicoId"><option value="">Asignar después</option>' + tecOptions() + '</select><span class="hint">Con técnico, la orden pasa directo a diagnóstico.</span></label>' +
      '<label class="f full"><span>Estado del equipo al llegar y trabajo solicitado <span class="req">*</span></span><textarea name="falla" required placeholder="Golpes, piezas faltantes, placa ilegible, síntomas informados por el cliente…"></textarea></label></div></fieldset>' +
      '<div class="row"><button class="btn btn-p" type="submit">Registrar recepción</button><a class="btn btn-g" href="#/">Cancelar</a></div></form>';
  }
  // Etiqueta imprimible con código QR que abre la ficha del equipo
  function viewEtiqueta(eid, otId) {
    var e = eq(eid);
    if (!e.id) return '<div class="empty">No se encontró el equipo.</div>';
    var url = location.href.split('#')[0] + '#/equipo/' + e.id, pl = planta(e.clienteId, e.plantaId);
    var qr = ''; try { qr = window.OT_QR.svg(url, { escala: 3, etiqueta: 'Código QR de la ficha del equipo' }); } catch (x) { qr = '<p class="small">No se pudo generar el código QR.</p>'; }
    return '<div class="row no-print" style="justify-content:space-between;margin-bottom:14px"><a href="' + (otId ? '#/ot/' + esc(otId) : '#/equipo/' + e.id) + '" class="small">← ' + (otId ? 'Continuar a la orden ' + esc(otId) : 'Volver a la ficha del equipo') + '</a><button class="btn btn-p" data-act="print">Imprimir etiqueta</button></div>' +
      (otId && e.tagInterno ? '<div class="note ok no-print" style="margin-bottom:14px">Se generó el TAG interno <strong>' + esc(e.tagInterno) + '</strong> porque el equipo no tiene número de serie legible. Imprima esta etiqueta y péguela en el equipo.</div>' : '') +
      '<article class="etiqueta"><div class="et-txt"><div class="row" style="gap:8px"><span class="brand-mark">' + GEAR + '</span><strong class="report-logo">SERTEACOM</strong></div>' +
      '<div class="et-tag">' + esc(e.tagInterno || e.tag || e.serie || e.id) + '</div><div><strong>' + eqName(e) + '</strong></div>' +
      '<div class="small">' + esc(cli(e.clienteId).nombre) + (pl ? ' · ' + esc(pl.nombre) : '') + '</div>' +
      '<div class="small">' + esc(e.sinSerie ? 'Sin serie legible' : 'Serie ' + e.serie) + (e.potencia ? ' · ' + esc(e.potencia) : '') + (e.tension ? ' · ' + esc(e.tension) : '') + '</div></div>' +
      '<div class="et-qr">' + qr + '<span class="small">Escanee para ver la ficha</span></div></article>' +
      '<p class="muted small no-print" style="margin-top:12px">El código abre la ficha del equipo (' + esc(url) + '). Desde otros dispositivos funciona cuando el sistema está publicado en un servidor.</p>';
  }

  // ---------- Documentos pendientes (jefe)
  // OT en ejecución o ya entregadas, aún sin facturar, a las que les falta un documento que el cliente exige
  var ST_DOCS = ['ejecucion', 'revision', 'despacho', 'coordinado', 'entregada', 'cerrada'];
  function docsPend() {
    return DB.ots.filter(function (o) {
      var fa = o.facturaId && byId(DB.facturas || [], o.facturaId);
      return ST_DOCS.indexOf(o.estado) >= 0 && !(fa && fa.estado !== 'anulada') && !o.resultado && docsFaltan(o).length;
    }).sort(function (a, b) { return cli(a.clienteId).nombre.localeCompare(cli(b.clienteId).nombre) || (a.id < b.id ? -1 : 1); });
  }
  function viewDocsPend() {
    var list = docsPend(), pg = paged(list, 'docs'), grupos = [];
    pg.rows.forEach(function (o) { var g = grupos[grupos.length - 1]; if (!g || g.cid !== o.clienteId) grupos.push(g = { cid: o.clienteId, ots: [] }); g.ots.push(o); });
    return head('Documentos pendientes', list.length + ' orden(es) en ejecución o entregadas a las que les falta un documento que el cliente exige para facturar.') +
      (list.length ? '<div class="stack" style="gap:18px">' + grupos.map(function (g) {
        var c = cli(g.cid);
        return '<section class="panel"><div class="panel-head"><h2>' + esc(c.nombre) + ' <span class="count-pill">' + list.filter(function (o) { return o.clienteId === g.cid; }).length + '</span></h2><span class="small muted">Exige para facturar: ' + esc((c.docsExigidos || []).join(', ')) + '</span></div>' +
          '<div class="table-wrap"><table><thead><tr><th>Orden</th><th>Equipo</th><th>Planta</th><th>Estado</th><th>Entregada</th><th>Falta</th></tr></thead><tbody>' + g.ots.map(function (o) {
            return '<tr class="click" data-href="#/ot/' + o.id + '" data-tabgo="documentos" tabindex="0"><td><strong>' + o.id + '</strong></td><td>' + eqName(eq(o.equipoId)) + '</td><td>' + esc((planta(o.clienteId, o.plantaId) || {}).nombre || '—') + '</td><td>' + badge(o.estado) + '</td><td>' + fmtD(o.fechas.entregada) + '</td><td>' + docsFaltan(o).map(function (k) { return '<span class="badge doc-pendiente">' + k + '</span>'; }).join(' ') + '</td></tr>';
          }).join('') + '</tbody></table></div></section>';
      }).join('') + '</div>' + pg.nav : '<div class="empty">No hay documentos pendientes. Todas las órdenes tienen los documentos que exige su cliente.</div>');
  }

  // ---------- Maestros (jefe): tipos de equipo, marcas y proveedores
  function viewMaestros() {
    var ed = UI.editMa || {};
    var lista = function (k) {
      var T = MAESTRO_TXT[k], it = ed.lista === k ? byId(DB.maestros[k], ed.id) : null, items = maestroOrden(k), pg = paged(items, 'ma-' + k);
      var uso = function (x) { return DB.equipos.filter(function (e) { return normTxt(e[T.campo]) === normTxt(x.nombre); }).length + (k === 'tipos' ? ' / ' + DB.catalogo.filter(function (c) { return normTxt(c.tipoEquipo) === normTxt(x.nombre); }).length : ''); };
      return '<section class="panel"><div class="panel-head"><h2>' + T.lista + ' <span class="count-pill">' + items.length + '</span></h2></div>' +
        '<form class="form" data-form="maestro" style="margin:10px 0"><input type="hidden" name="lista" value="' + k + '"><input type="hidden" name="id" value="' + (it ? it.id : '') + '">' +
        '<div class="row"><label class="sr" for="ma-' + k + '">' + (it ? 'Nuevo nombre' : 'Agregar') + '</label><input id="ma-' + k + '" name="nombre" value="' + esc(it ? it.nombre : '') + '" placeholder="' + (k === 'tipos' ? 'Nuevo tipo de equipo' : 'Nueva marca') + '" style="flex:1 1 200px"><button class="btn btn-p btn-sm">' + (it ? 'Renombrar' : 'Agregar') + '</button>' +
        (it ? '<button type="button" class="btn btn-g btn-sm" data-act="editma" data-lista="" data-mid="">Cancelar</button>' : '') + '</div>' +
        (it ? '<span class="hint">El nuevo nombre se aplica a los equipos' + (k === 'tipos' ? ' y a los trabajos del catálogo' : '') + ' que hoy dicen «' + esc(it.nombre) + '».</span>' : '<span class="hint">No se aceptan nombres repetidos (se comparan sin mayúsculas, tildes ni espacios dobles).</span>') + '</form>' +
        '<div class="table-wrap"><table><thead><tr><th>Nombre</th><th>' + (k === 'tipos' ? 'Equipos / catálogo' : 'Equipos') + '</th><th><span class="sr">Acciones</span></th></tr></thead><tbody>' + pg.rows.map(function (x) {
          return '<tr><td>' + esc(x.nombre) + '</td><td>' + uso(x) + '</td><td><button type="button" class="btn btn-o btn-sm" data-act="editma" data-lista="' + k + '" data-mid="' + x.id + '">Renombrar</button></td></tr>';
        }).join('') + '</tbody></table></div>' + pg.nav + '</section>';
    };
    var pe = UI.editPv ? byId(DB.proveedores, UI.editPv) : null, v = pe || {}, pgp = paged(DB.proveedores, 'proveedores');
    var inp = function (n, l, req, ph) { return '<label class="f"><span>' + l + (req ? ' <span class="req">*</span>' : '') + '</span><input name="' + n + '" value="' + esc(v[n] || '') + '"' + (ph ? ' placeholder="' + ph + '"' : '') + '></label>'; };
    return head('Maestros', 'Listas comunes para que todos escriban igual: tipos de equipo, marcas y proveedores. Los formularios de equipos, recepción y catálogo usan estas listas.') +
      '<div class="grid" style="--min:320px;margin-bottom:18px">' + lista('tipos') + lista('marcas') + '</div>' +
      '<div class="cols"><section class="panel"><h2 style="margin-bottom:10px">Proveedores <span class="count-pill">' + DB.proveedores.length + '</span></h2><div class="table-wrap"><table><thead><tr><th>Razón social</th><th>RUT</th><th>Giro</th><th>Contacto</th><th><span class="sr">Acciones</span></th></tr></thead><tbody>' + pgp.rows.map(function (p) {
        return '<tr><td><strong>' + esc(p.razon) + '</strong></td><td class="nowrap">' + esc(p.rut) + '</td><td>' + esc(p.giro || '—') + '</td><td>' + esc(p.contacto || '—') + (p.email ? '<span class="sub">' + esc(p.email) + '</span>' : '') + (p.telefono ? '<span class="sub">' + esc(p.telefono) + '</span>' : '') + '</td><td><button type="button" class="btn btn-o btn-sm" data-act="editpv" data-pid="' + p.id + '">Editar</button></td></tr>';
      }).join('') + (DB.proveedores.length ? '' : '<tr><td colspan="5" class="muted">Sin proveedores.</td></tr>') + '</tbody></table></div>' + pgp.nav + '</section>' +
      '<aside class="panel"><h2 style="margin-bottom:12px">' + (pe ? 'Editar proveedor' : 'Agregar proveedor') + '</h2><form class="form" data-form="proveedor" novalidate><input type="hidden" name="id" value="' + esc(v.id || '') + '">' +
      inp('razon', 'Razón social', true) + inp('rut', 'RUT', true, '76.123.456-0') + '<span class="hint">Se valida el dígito verificador. No se puede repetir.</span>' + inp('giro', 'Giro') + inp('contacto', 'Contacto') + inp('email', 'Correo') + inp('telefono', 'Teléfono') +
      '<div class="row"><button class="btn btn-p">Guardar</button>' + (pe ? '<button type="button" class="btn btn-g" data-act="editpv" data-pid="">Cancelar edición</button>' : '') + '</div></form></aside></div>';
  }

  // ---------- Informe mensual de control (jefe)
  // Órdenes entregadas en el mes según la fecha real de entrega (despacho o retiro), no la de creación
  function fechaSalida(o) { return (o.despacho && o.despacho.fechaEntrega) || o.fechas.entregada || null; }
  function informeMensual() {
    var F = UI.im || {}, max = hoy().slice(0, 7), mes = F.mes, aviso = '';
    if (!/^\d{4}-\d{2}$/.test(mes || '') || mes < '2015-01' || mes > max) { if (mes) aviso = 'Mes fuera de rango (enero de 2015 al mes actual): se muestra el mes actual.'; mes = max; }
    var list = DB.ots.filter(function (o) { var fs = fechaSalida(o); return fs && ['entregada', 'cerrada'].indexOf(o.estado) >= 0 && isoDia(fs).slice(0, 7) === mes && (!F.emisora || o.emisoraId === F.emisora); })
      .sort(function (a, b) { return new Date(fechaSalida(a)) - new Date(fechaSalida(b)); });
    return { mes: mes, F: F, list: list, aviso: aviso };
  }
  function filaInforme(o) {
    var e = eq(o.equipoId), q = o.cotizacion, apr = !!(q && q.respuesta && q.respuesta.aprobada), fa = facDe(o);
    return { o: o, equipo: [e.tipo, e.marca, e.modelo].filter(function (x) { return x && x !== '—'; }).join(' '), fecha: fechaSalida(o), guia: (o.despacho && o.despacho.guia) || '', pres: apr ? neto(q) : null, fa: fa, saldo: fa ? saldo(fa) : null };
  }
  function viewInformeMensual() {
    var r = informeMensual(), filas = r.list.map(filaInforme), pg = paged(filas, 'im'), facs = {};
    filas.forEach(function (x) { if (x.fa) facs[x.fa.id] = x.fa; });
    var fu = Object.keys(facs).map(function (k) { return facs[k]; });
    var tPres = filas.reduce(function (a, x) { return a + (x.pres || 0); }, 0), tFac = fu.reduce(function (a, fa) { return a + fa.total; }, 0), tSal = fu.reduce(function (a, fa) { return a + saldo(fa); }, 0);
    var sinFac = filas.filter(function (x) { return !x.fa && !x.o.resultado && x.pres > 0; }).length;
    var nMes = new Date(r.mes + '-15T12:00').toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
    return head('Informe mensual de control', 'Órdenes entregadas en ' + nMes + ' según la fecha real de entrega, con presupuesto aprobado, documentos del cliente, factura y estado de pago.', '<button class="btn btn-o" data-act="csvim">Exportar CSV</button>') +
      '<section class="panel" style="margin-bottom:18px"><div class="filters"><label class="small" for="im-mes">Mes</label><input type="month" id="im-mes" data-fgrupo="im" data-fname="mes" value="' + r.mes + '" min="2015-01" max="' + hoy().slice(0, 7) + '">' +
      filtroSel('im', 'emisora', [['', 'Todas las empresas emisoras']].concat(DB.emisoras.map(function (e) { return [e.id, e.razon]; })), r.F.emisora || '', 'Empresa emisora') +
      (r.F.mes || r.F.emisora ? '<button class="btn btn-g btn-sm" data-act="clearim">Limpiar filtros</button>' : '') + '</div>' + (r.aviso ? '<div class="note warn" style="margin-top:10px">' + r.aviso + '</div>' : '') + '</section>' +
      '<div class="grid" style="--min:180px;margin-bottom:18px"><div class="kpi"><b>' + filas.length + '</b><span>Órdenes entregadas</span></div><div class="kpi"><b>' + money(tPres) + '</b><span>Presupuestos aprobados (neto)</span></div><div class="kpi"><b>' + money(tFac) + '</b><span>Facturado (' + fu.length + ' factura(s), con IVA)</span></div><div class="kpi ' + (tSal ? 'or' : '') + '"><b>' + money(tSal) + '</b><span>Saldo por cobrar</span></div><div class="kpi ' + (sinFac ? 'bad' : 'ok') + '"><b>' + sinFac + '</b><span>Entregadas sin facturar</span></div></div>' +
      '<section class="panel"><div class="table-wrap"><table><thead><tr><th>OT</th><th>Cliente</th><th>Equipo</th><th>Fecha de entrega</th><th>Guía</th><th>Presupuesto aprobado</th><th>OC</th><th>HES</th><th>Factura</th><th>Estado de pago</th><th>Saldo</th></tr></thead><tbody>' +
      pg.rows.map(function (x) {
        var o = x.o, multi = x.fa && x.fa.otIds.length > 1;
        return '<tr class="click" data-href="#/ot/' + o.id + '" tabindex="0"><td class="nowrap"><strong>' + o.id + '</strong>' + resBadge(o) + '</td><td>' + esc(cli(o.clienteId).nombre) + '</td><td>' + esc(x.equipo) + '</td><td class="nowrap">' + fmtD(x.fecha) + '</td><td class="nowrap">' + esc(x.guia || (o.despacho && o.despacho.tipo === 'retiro' ? 'Retiro' : '—')) + '</td>' +
          '<td class="nowrap">' + (x.pres != null ? money(x.pres) : '<span class="muted">—</span>') + '</td><td class="nowrap">' + esc(docNum(o, 'OC') || '—') + '</td><td class="nowrap">' + esc(docNum(o, 'HES') || '—') + '</td>' +
          '<td class="nowrap">' + (x.fa ? '<a href="#/factura/' + x.fa.id + '">N° ' + esc(x.fa.numero) + '</a>' + (multi ? '<span class="sub">' + x.fa.otIds.length + ' órdenes</span>' : '') : (o.resultado ? '<span class="muted">No aplica</span>' : '<span class="bad-txt">Sin factura</span>')) + '</td>' +
          '<td>' + (x.fa ? facBadge(x.fa) : '—') + '</td><td class="nowrap">' + (x.fa ? money(x.saldo) : '—') + '</td></tr>';
      }).join('') + (filas.length ? '' : '<tr><td colspan="11" class="muted">No hay órdenes entregadas en ' + nMes + (r.F.emisora ? ' para esta empresa emisora' : '') + '.</td></tr>') + '</tbody></table></div>' + pg.nav +
      (fu.some(function (fa) { return fa.otIds.length > 1; }) ? '<p class="hint" style="margin-top:8px">Una factura con varias órdenes muestra su saldo en cada fila, pero se suma una sola vez en los totales.</p>' : '') + '</section>';
  }
  function csvInforme() {
    var r = informeMensual();
    download('informe-mensual-' + r.mes + (r.F.emisora ? '-' + rutLimpio(emisora(r.F.emisora).rut) : '') + '.csv', [['OT', 'Cliente', 'RUT cliente', 'Equipo', 'Empresa emisora', 'Fecha de entrega', 'Guía de despacho', 'Resultado', 'Presupuesto aprobado (neto)', 'OC', 'HES', 'Factura', 'Total factura', 'Estado de pago', 'Saldo factura']].concat(r.list.map(filaInforme).map(function (x) {
      var o = x.o;
      return [o.id, cli(o.clienteId).nombre, cli(o.clienteId).rut, x.equipo, emisora(o.emisoraId).razon, isoDia(x.fecha), x.guia, o.resultado ? RESULTADOS[o.resultado] : 'Reparado', x.pres != null ? x.pres : '', docNum(o, 'OC'), docNum(o, 'HES'), x.fa ? x.fa.numero : '', x.fa ? x.fa.total : '', x.fa ? C.FAC_EST[x.fa.estado] : (o.resultado ? 'No aplica' : 'Sin factura'), x.fa ? x.saldo : ''];
    })));
  }

  // ---------- Empresas emisoras (jefe)
  function viewEmisoras() {
    var ed = UI.editEm ? byId(DB.emisoras, UI.editEm) : null, v = ed || {};
    var pg = paged(DB.emisoras, 'emisoras');
    var inp = function (n, l, req) { return '<label class="f"><span>' + l + (req ? ' <span class="req">*</span>' : '') + '</span><input name="' + n + '" value="' + esc(v[n] || '') + '"' + (req ? ' required' : '') + '></label>'; };
    return head('Empresas emisoras', 'Razones sociales de Serteacom que emiten órdenes, presupuestos y facturas.') +
      '<div class="cols"><section class="panel"><div class="table-wrap"><table><thead><tr><th>Razón social</th><th>RUT</th><th>Giro</th><th>Dirección</th><th>Órdenes</th><th><span class="sr">Acciones</span></th></tr></thead><tbody>' + pg.rows.map(function (e) {
        return '<tr><td><strong>' + esc(e.razon) + '</strong></td><td class="nowrap">' + esc(e.rut) + '</td><td>' + esc(e.giro) + '</td><td>' + esc(e.direccion) + (e.comuna ? ', ' + esc(e.comuna) : '') + '</td><td>' + DB.ots.filter(function (o) { return o.emisoraId === e.id; }).length + '</td><td><button type="button" class="btn btn-o btn-sm" data-act="editem" data-eid="' + e.id + '">Editar</button></td></tr>';
      }).join('') + '</tbody></table></div>' + pg.nav + '</section>' +
      '<aside class="panel"><h2 style="margin-bottom:12px">' + (ed ? 'Editar empresa emisora' : 'Agregar empresa emisora') + '</h2><form class="form" data-form="emisora"><input type="hidden" name="id" value="' + esc(v.id || '') + '">' +
      inp('razon', 'Razón social', true) + inp('rut', 'RUT', true) + inp('giro', 'Giro', true) + inp('direccion', 'Dirección', true) + inp('comuna', 'Comuna') + inp('telefono', 'Teléfono') +
      '<div class="row"><button class="btn btn-p">Guardar</button>' + (ed ? '<button type="button" class="btn btn-g" data-act="editem" data-eid="">Cancelar edición</button>' : '') + '</div></form></aside></div>';
  }

  // ---------- Clientes, técnicos, bitácora (jefe)
  function docsChecks(sel) {
    return '<fieldset><legend>Documentos exigidos para facturar</legend><div class="row">' + C.DOCS.map(function (d) { return '<label class="check"><input type="checkbox" name="dx_' + d.k + '"' + ((sel || []).indexOf(d.k) >= 0 ? ' checked' : '') + '> ' + d.k + '</label>'; }).join('') + '</div></fieldset>';
  }
  function viewCliente(id) {
    var c = byId(DB.clientes, id);
    if (!c) return '<div class="empty">No se encontró el cliente. <a href="#/clientes">Volver</a></div>';
    var cf = function (name, inner) { return '<form class="form" data-form="' + name + '" data-cid="' + c.id + '">' + inner + '</form>'; };
    var plantas = (c.plantas || []).map(function (p) {
      return '<section class="panel"><div class="panel-head"><h3>' + esc(p.nombre) + '</h3><span class="small muted">' + esc([p.direccion, p.comuna].filter(Boolean).join(', ')) + ' · ' + DB.equipos.filter(function (e) { return e.plantaId === p.id; }).length + ' equipo(s)</span></div>' +
        ((p.supervisores || []).length ? '<div class="table-wrap"><table><thead><tr><th>Supervisor</th><th>Cargo</th><th>Correo</th><th>Teléfono</th></tr></thead><tbody>' + p.supervisores.map(function (s) { return '<tr><td>' + esc(s.nombre) + '</td><td>' + esc(s.cargo || '—') + '</td><td>' + esc(s.email || '—') + '</td><td class="nowrap">' + esc(s.telefono || '—') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small">Sin supervisores registrados.</p>') + '</section>';
    }).join('');
    return '<div class="row" style="margin-bottom:10px"><a href="#/clientes" class="small">← Volver a clientes</a></div>' + head(esc(c.nombre), 'RUT ' + esc(c.rut) + ' · ' + esc(c.sector), '<button type="button" class="btn btn-o" data-filtercli="' + c.id + '">Ver sus órdenes</button>') +
      '<div class="cols"><div class="stack"><h2>Plantas y supervisores</h2>' + (plantas || '<div class="empty">Sin plantas.</div>') +
      '<div class="grid" style="--min:300px"><section class="panel"><h3 style="margin-bottom:10px">Agregar planta</h3>' + cf('planta', '<label class="f"><span>Nombre <span class="req">*</span></span><input name="nombre" required></label><label class="f">Dirección<input name="direccion"></label><label class="f">Comuna<input name="comuna"></label><button class="btn btn-d">Agregar planta</button>') + '</section>' +
      '<section class="panel"><h3 style="margin-bottom:10px">Agregar supervisor</h3>' + cf('supervisor', '<label class="f"><span>Planta <span class="req">*</span></span><select name="plantaId" required><option value="">Seleccione…</option>' + (c.plantas || []).map(function (p) { return '<option value="' + p.id + '">' + esc(p.nombre) + '</option>'; }).join('') + '</select></label><label class="f"><span>Nombre <span class="req">*</span></span><input name="nombre" required></label><label class="f">Cargo<input name="cargo"></label><label class="f">Correo<input type="email" name="email"></label><label class="f">Teléfono<input name="telefono"></label><button class="btn btn-d">Agregar supervisor</button>') + '</section></div></div>' +
      '<aside class="panel"><h2 style="margin-bottom:12px">Datos del cliente</h2>' + cf('clienteDatos', '<label class="f"><span>Empresa <span class="req">*</span></span><input name="nombre" required value="' + esc(c.nombre) + '"></label><label class="f"><span>RUT <span class="req">*</span></span><input name="rut" required value="' + esc(c.rut) + '"></label>' +
        '<label class="f">Sector<select name="sector">' + ['Minería', 'Sanitarias', 'Industria', 'Otro'].map(function (s) { return '<option' + (s === c.sector ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></label><label class="f">Dirección comercial<input name="direccion" value="' + esc(c.direccion || '') + '"></label>' +
        docsChecks(c.docsExigidos) + '<span class="hint">Al facturar se verifica que cada orden tenga estos documentos recibidos.</span><button class="btn btn-p">Guardar cambios</button>') + '</aside></div>';
  }
  function viewClientes() {
    var pgc;
    return head('Clientes', 'Empresas con acceso al portal de solicitudes.') + tempBox() + '<div class="cols"><section class="panel"><div class="table-wrap"><table><thead><tr><th>Empresa</th><th>Sector</th><th>Plantas</th><th>Exige para facturar</th><th>Usuarios</th><th>Equipos</th><th>Órdenes activas</th><th>Cerradas</th><th>Evaluación</th></tr></thead><tbody>' + (pgc = paged(DB.clientes, 'clientes')).rows.map(function (c) {
      var os = DB.ots.filter(function (o) { return o.clienteId === c.id; }), ev = os.filter(function (o) { return o.evaluacion && o.evaluacion.nota; });
      return '<tr class="click" data-href="#/cliente/' + c.id + '" tabindex="0"><td><strong>' + esc(c.nombre) + '</strong><span class="sub">RUT ' + esc(c.rut) + '</span></td><td>' + esc(c.sector) + '</td><td>' + (c.plantas || []).length + '</td><td>' + esc((c.docsExigidos || []).join(', ') || '—') + '</td><td>' + DB.users.filter(function (u) { return u.clienteId === c.id; }).map(function (u) { return esc(u.nombre); }).join('<br>') + '</td><td>' + DB.equipos.filter(function (e) { return e.clienteId === c.id; }).length + '</td><td>' + os.filter(active).length + '</td><td>' + os.filter(function (o) { return o.estado === 'cerrada'; }).length + '</td><td>' + (ev.length ? (ev.reduce(function (a, o) { return a + o.evaluacion.nota; }, 0) / ev.length).toFixed(1) + '/5' : '—') + '</td></tr>';
    }).join('') + '</tbody></table></div>' + pgc.nav + '<p class="hint" style="margin-top:8px">Haga clic en un cliente para ver y editar sus plantas, supervisores y documentos exigidos.</p></section>' +
      '<aside class="panel"><h2 style="margin-bottom:12px">Agregar cliente</h2><form class="form" data-form="cliente"><label class="f"><span>Empresa <span class="req">*</span></span><input name="nombre" required></label><label class="f"><span>RUT <span class="req">*</span></span><input name="rut" required placeholder="76.123.456-0"><span class="hint">Se valida el dígito verificador. No se puede repetir.</span></label><label class="f">Sector<select name="sector"><option>Minería</option><option>Sanitarias</option><option>Industria</option><option>Otro</option></select></label><label class="f">Dirección<input name="direccion"></label><label class="f">Comuna<input name="comuna"></label><label class="f">Nombre de la primera planta<input name="planta" placeholder="Casa matriz"></label>' + docsChecks([]) + '<label class="f">Nombre del contacto<input name="contacto"></label><label class="f"><span>Correo del contacto <span class="req">*</span></span><input type="email" name="email" required></label><button class="btn btn-p">Crear cliente y usuario</button><p class="hint">En el sistema real se enviaría una invitación por correo para activar la cuenta.</p></form></aside></div>';
  }
  function tempBox() {
    var t = UI.temp, u = t && byId(DB.users, t.uid);
    if (!u) return '';
    return '<div class="temp-box" role="status"><div><strong>' + (t.motivo === 'creado' ? 'Usuario creado: ' : 'Contraseña restablecida: ') + esc(u.nombre) + '</strong>' +
      '<p class="small">Entregue estos datos a la persona por un canal seguro. La contraseña temporal se muestra <b>solo esta vez</b> y deberá cambiarla al ingresar.</p></div>' +
      '<dl class="kv" style="grid-template-columns:150px 1fr"><dt>Correo</dt><dd>' + esc(u.email) + '</dd><dt>Contraseña temporal</dt><dd><code class="temp-pass">' + esc(t.pass) + '</code> <button type="button" class="btn btn-g btn-sm" data-act="copytemp">Copiar</button></dd></dl>' +
      '<div><button type="button" class="btn btn-o btn-sm" data-act="closetemp">Listo, ya la entregué</button></div></div>';
  }
  function viewUsuarios() {
    var order = { jefe: 0, tecnico: 1, cliente: 2 };
    var list = DB.users.slice().sort(function (a, b) { return order[a.rol] - order[b.rol] || a.nombre.localeCompare(b.nombre); });
    var pgu = paged(list, 'usuarios');
    var rows = pgu.rows.map(function (u) {
      var estado = u.cambiarClave ? '<span class="badge st-aprobacion">Contraseña temporal</span>' : '<span class="badge st-cerrada">Activa</span>';
      var accion = u.id === ME.id ? '<a href="#/clave" class="small">Cambiar la mía</a>' : '<button type="button" class="btn btn-o btn-sm" data-act="resetpass" data-uid="' + u.id + '" aria-label="Restablecer contraseña de ' + esc(u.nombre) + '">Restablecer</button>';
      return '<tr><td><div class="row" style="gap:10px;flex-wrap:nowrap">' + avatar(u) + '<span class="nowrap"><strong>' + esc(u.nombre) + '</strong><span class="sub">' + esc(u.cargo || '') + '</span><span class="sub">' + esc(u.email) + '</span></span></div></td>' +
        '<td>' + rolName(u.rol) + (u.rol === 'cliente' ? '<span class="sub">' + esc(cli(u.clienteId).nombre) + '</span>' : '') + '</td>' +
        '<td>' + estado + (u.claveFecha ? '<span class="sub">' + fmtD(u.claveFecha) + '</span>' : '') + '</td><td class="nowrap">' + accion + '</td></tr>';
    }).join('');
    var clientes = DB.clientes.map(function (c) { return '<option value="' + c.id + '">' + esc(c.nombre) + '</option>'; }).join('');
    return head('Usuarios y accesos', 'Cree cuentas para jefes, técnicos y clientes, y restablezca contraseñas olvidadas.') + tempBox() +
      '<div class="cols"><section class="panel"><div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Perfil</th><th>Contraseña</th><th><span class="sr">Acciones</span></th></tr></thead><tbody>' + rows + '</tbody></table></div>' + pgu.nav + '</section>' +
      '<aside class="panel"><h2 style="margin-bottom:12px">Crear usuario</h2><form class="form" data-form="usuario" data-newuser>' +
      '<label class="f"><span>Nombre completo <span class="req">*</span></span><input name="nombre" required></label>' +
      '<label class="f"><span>Correo electrónico <span class="req">*</span></span><input type="email" name="email" required autocomplete="off"></label>' +
      '<label class="f"><span>Perfil <span class="req">*</span></span><select name="rol" data-pickrol required><option value="tecnico">Técnico</option><option value="cliente">Cliente</option><option value="jefe">Jefe de operaciones</option></select></label>' +
      '<label class="f">Cargo<input name="cargo" placeholder="Ej.: Técnico mecánico"></label>' +
      '<label class="f" data-rolfield="tecnico">Especialidad<input name="esp" placeholder="Ej.: Bombas y reductores"></label>' +
      '<label class="f" data-rolfield="cliente" hidden><span>Empresa <span class="req">*</span></span><select name="clienteId"><option value="">Seleccione…</option>' + clientes + '</select><span class="hint">¿Empresa nueva? Créela en <a href="#/clientes">Clientes</a>.</span></label>' +
      '<button class="btn btn-p">Crear usuario</button><p class="hint">Se generará una contraseña temporal que la persona deberá cambiar en su primer ingreso.</p></form></aside></div>';
  }
  function viewClave() {
    var forced = !!ME.cambiarClave;
    var form = '<form class="form" data-form="clave" novalidate>' +
      (forced ? '' : '<label class="f">Contraseña actual<input type="password" name="actual" autocomplete="current-password" required></label>') +
      '<label class="f">Contraseña nueva<input type="password" name="nueva" autocomplete="new-password" required><span class="hint">Al menos 8 caracteres, con letras y números.</span></label>' +
      '<label class="f">Repita la contraseña nueva<input type="password" name="repetir" autocomplete="new-password" required></label>' +
      '<div class="note bad" data-loginerr role="alert" hidden></div>' +
      '<button class="btn btn-p' + (forced ? ' btn-block' : '') + '">Guardar contraseña</button></form>';
    if (!forced) return head('Cambiar contraseña', 'Actualice la contraseña con la que ingresa al sistema.') + '<section class="panel" style="max-width:480px">' + form + '</section>';
    return '<div class="login"><aside class="login-side"><div class="stack" style="gap:28px"><a class="brand" style="padding:0"><span class="brand-mark">' + GEAR + '</span><span><b>SERTEACOM</b><small>Trazabilidad de trabajos</small></span></a>' +
      '<h1>Bienvenido(a), ' + esc(ME.nombre.split(' ')[0]) + '.</h1><p>Por seguridad, reemplace la contraseña temporal que recibió por una que solo usted conozca.</p></div></aside>' +
      '<main class="login-main"><div class="login-card"><div><h2 style="font-size:26px">Cree su contraseña</h2><p class="muted">' + esc(ME.email) + '</p></div>' + form +
      '<div><button type="button" class="btn btn-g btn-sm" data-act="logout">Cancelar y cerrar sesión</button></div></div></main></div>';
  }
  function viewTecnicos() {
    return head('Técnicos', 'Carga de trabajo y desempeño del equipo técnico.') + '<div class="grid" style="--min:300px">' + DB.users.filter(function (u) { return u.rol === 'tecnico'; }).map(function (t) {
      var os = DB.ots.filter(function (o) { return o.tecnicoId === t.id; }), act = os.filter(active), hrs = 0;
      os.forEach(function (o) { o.horas.forEach(function (h) { if (h.tecId === t.id && Date.now() - new Date(h.fecha) < 30 * DAY) hrs += h.horas; }); });
      var closed = os.filter(function (o) { return o.estado === 'cerrada'; }), ontime = os.filter(function (o) { return o.plazoCompromiso && (o.fechas.entregada || o.fechas.despacho); });
      return '<section class="panel stack" style="gap:12px"><div class="row">' + avatar(t) + '<div><h2 style="font-size:17px">' + esc(t.nombre) + '</h2><span class="small muted">' + esc(t.cargo) + ' · ' + esc(t.esp) + '</span></div></div>' +
        '<div class="grid" style="--min:110px;gap:10px">' + kpi(act.length, 'Activas') + kpi(act.filter(function (o) { return o.estado === 'ejecucion'; }).length, 'En ejecución') + kpi(hrs + ' h', 'Horas 30 días') + kpi(ontime.length ? Math.round(ontime.filter(function (o) { return sla(o).c === 'sla-ok'; }).length * 100 / ontime.length) + '%' : '—', 'A tiempo') + '</div>' +
        '<div>' + (act.length ? act.map(function (o) { return '<a href="#/ot/' + o.id + '" class="row small" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);text-decoration:none;color:var(--ink)"><span>' + o.id + ' · ' + eqName(eq(o.equipoId)) + '</span>' + badge(o.estado) + '</a>'; }).join('') : '<p class="muted small">Sin órdenes activas.</p>') + '</div><span class="small muted">' + closed.length + ' órdenes cerradas</span></section>';
    }).join('') + '</div>';
  }
  function allLog() {
    // Historial de cada OT + bitácora general (cambios sin orden asociada, por ejemplo en clientes o maestros)
    var rows = []; DB.ots.forEach(function (o) { o.historial.forEach(function (h) { rows.push([o, h]); }); });
    (DB.bitacora || []).forEach(function (h) { rows.push([null, h]); });
    rows.sort(function (a, b) { return a[1].fecha < b[1].fecha ? 1 : -1; });
    var q = UI.bq.toLowerCase();
    return rows.filter(function (r) { return !q || ((r[0] ? r[0].id + ' ' + cli(r[0].clienteId).nombre : 'general') + ' ' + r[1].accion + ' ' + r[1].detalle + ' ' + user(r[1].user).nombre).toLowerCase().indexOf(q) >= 0; });
  }
  function viewBitacora() {
    var all = allLog(), pg = paged(all, 'bitacora'), rows = pg.rows;
    return head('Bitácora del sistema', 'Todas las acciones registradas, de todos los usuarios. Útil para auditorías ISO 9001.', '<button class="btn btn-o" data-act="csvlog">Exportar CSV</button>') +
      '<section class="panel"><div class="filters"><label class="sr" for="bq">Filtrar</label><input id="bq" data-bq placeholder="Filtrar por orden, usuario, cliente o acción" value="' + esc(UI.bq) + '" style="flex:1 1 320px"></div><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Orden</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>' +
      rows.map(function (r) { var u = user(r[1].user); return '<tr><td class="nowrap small">' + fmtDT(r[1].fecha) + '</td><td>' + (r[0] ? '<a href="#/ot/' + r[0].id + '">' + r[0].id + '</a><span class="sub">' + esc(cli(r[0].clienteId).nombre) + '</span>' : '<span class="muted">General</span>') + '</td><td>' + esc(u.nombre) + '<span class="sub">' + esc(u.rol === 'cliente' ? 'Cliente' : rolName(u.rol)) + '</span></td><td>' + esc(r[1].accion) + '</td><td class="small">' + esc(r[1].detalle) + '</td></tr>'; }).join('') + '</tbody></table></div>' + pg.nav + '</section>';
  }

  // ------------------------------------------------------------ CSV
  function download(name, rows) {
    var csv = '﻿' + rows.map(function (r) { return r.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  // ------------------------------------------------------------ enrutador
  function render() {
    var app = document.getElementById('app');
    TBL = 0;
    if (!ME) { if (location.hash && location.hash !== '#/' && location.hash !== '#') UI.volver = location.hash; app.innerHTML = viewLogin(); document.title = 'Ingresar · Serteacom OT'; return; }
    if (ME.cambiarClave) { app.innerHTML = viewClave(); document.title = 'Cree su contraseña · Serteacom OT'; return; }
    var p = (location.hash.replace(/^#\/?/, '') || '').split('/');
    var v, t = 'Serteacom OT';
    switch (p[0]) {
      case '': v = viewHome(); t = 'Panel'; break;
      case 'ordenes': v = viewList(); t = 'Órdenes'; break;
      case 'nueva': v = viewNew(); t = 'Nueva solicitud'; break;
      case 'ot': v = viewOT(p[1]); t = p[1]; break;
      case 'informe': v = viewReport(p[1]); t = 'Informe ' + p[1]; break;
      case 'salida': v = viewSalida(p[1]); t = 'Informe de salida ' + (p[1] || ''); break;
      case 'nc': v = ME.rol === 'jefe' ? (p[1] ? viewNC(p[1], p[2]) : viewNCs()) : viewHome(); t = p[1] && p[1] !== 'nueva' ? p[1] : 'No conformidades'; break;
      case 'tablero': v = ME.rol === 'jefe' ? viewBoard() : viewHome(); t = 'Tablero'; break;
      case 'equipos': v = viewEquipos(); t = 'Equipos'; break;
      case 'equipo': v = viewEquipo(p[1]); t = 'Equipo'; break;
      case 'clientes': v = ME.rol === 'jefe' ? viewClientes() : viewHome(); t = 'Clientes'; break;
      case 'recepcion': v = ME.rol === 'jefe' ? viewRecepcion() : viewHome(); t = 'Recepción en taller'; break;
      case 'etiqueta': v = ME.rol !== 'cliente' ? viewEtiqueta(p[1], p[2]) : viewHome(); t = 'Etiqueta del equipo'; break;
      case 'cliente': v = ME.rol === 'jefe' ? viewCliente(p[1]) : viewHome(); t = 'Cliente'; break;
      case 'emisoras': v = ME.rol === 'jefe' ? viewEmisoras() : viewHome(); t = 'Empresas emisoras'; break;
      case 'documentos': v = ME.rol === 'jefe' ? viewDocsPend() : viewHome(); t = 'Documentos pendientes'; break;
      case 'presupuestar': v = ME.rol === 'jefe' ? viewPresupuestar(p[1]) : viewHome(); t = 'Presupuesto ' + (p[1] || ''); break;
      case 'presupuesto': v = viewPresupuesto(p[1]); t = 'Presupuesto ' + (p[1] || ''); break;
      case 'catalogo': v = ME.rol === 'jefe' ? viewCatalogo() : viewHome(); t = 'Catálogo de trabajos'; break;
      case 'maestros': v = ME.rol === 'jefe' ? viewMaestros() : viewHome(); t = 'Maestros'; break;
      case 'informe-mensual': v = ME.rol === 'jefe' ? viewInformeMensual() : viewHome(); t = 'Informe mensual de control'; break;
      case 'facturas': v = ME.rol !== 'tecnico' ? viewFacturas() : viewHome(); t = ME.rol === 'jefe' ? 'Facturas' : 'Mis facturas'; break;
      case 'factura': v = ME.rol !== 'tecnico' ? viewFactura(p[1]) : viewHome(); t = 'Factura'; break;
      case 'facturar': v = ME.rol === 'jefe' ? viewFacturar(p[1]) : viewHome(); t = 'Nueva factura'; break;
      case 'cobranza': v = ME.rol === 'jefe' ? viewCobranza() : viewHome(); t = 'Cuentas por cobrar'; break;
      case 'tecnicos': v = ME.rol === 'jefe' ? viewTecnicos() : viewHome(); t = 'Técnicos'; break;
      case 'usuarios': v = ME.rol === 'jefe' ? viewUsuarios() : viewHome(); t = 'Usuarios'; break;
      case 'clave': v = viewClave(); t = 'Cambiar contraseña'; break;
      case 'bitacora': v = ME.rol === 'jefe' ? viewBitacora() : viewHome(); t = 'Bitácora'; break;
      default: v = viewHome();
    }
    app.innerHTML = layout(v);
    document.title = t + ' · Serteacom OT';
    var qf = document.querySelector('form[data-form=cotizar]'); if (qf) recalcPresupuesto(qf);
    var ff = document.querySelector('form[data-form=factura]'); if (ff) recalcFactura(ff);
  }

  // ------------------------------------------------------------ eventos
  // Fila de tabla que abre una ficha (opcionalmente en una pestaña dada)
  function goRow(row) {
    var h = row.getAttribute('data-href'), tg = row.getAttribute('data-tabgo');
    if (tg) UI.tab[h.split('/').pop()] = tg;
    location.hash = h;
  }
  // Listas dependientes: muestra solo las opciones cuyo atributo coincide con el valor elegido
  function filtrarOpts(sel, attr, val) {
    if (!sel) return;
    Array.prototype.forEach.call(sel.options, function (op) { var c = op.getAttribute(attr); op.hidden = !!c && c !== val; });
    if (sel.selectedOptions[0] && sel.selectedOptions[0].hidden) sel.value = '';
    var vis = Array.prototype.filter.call(sel.options, function (op) { return op.value && !op.hidden; });
    if (!sel.value && vis.length === 1) sel.value = vis[0].value;
  }
  function elegirPlanta(form) {
    var pl = form.querySelector('[data-pickplanta]');
    if (pl) filtrarOpts(form.querySelector('[data-picksup]'), 'data-planta', pl.value);
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    var pick = t.closest('[data-pickuser]');
    if (pick) {
      var pu = byId(DB.users, pick.getAttribute('data-pickuser')), pf = pick.closest('form');
      if (pu && pf) {
        // Maqueta: si el usuario aún usa la contraseña de demostración, se completa sola
        var dp = DEMO_PASS[pu.rol], auto = !pu.cambiarClave && pu.clave === passHash(pu, dp);
        pf.email.value = pu.email; pf.pass.value = auto ? dp : '';
        pf.querySelector('[data-loginerr]').hidden = true; markPicked(pf, pu.id);
        (auto ? pf.querySelector('[type=submit]') : pf.pass).focus();
      }
      return;
    }
    var act = t.closest('[data-act]');
    if (act) {
      var a = act.getAttribute('data-act');
      if (a === 'reset') { e.preventDefault(); if (confirm('¿Restablecer todos los datos de demostración? Se perderán los cambios hechos.')) { DB = C.seed(); save(); setMe(null); UI.f = { estado: '', cliente: '', tecnico: '', q: '' }; location.hash = '#/'; render(); toast('Datos restablecidos.'); } return; }
      if (a === 'logout') { UI.temp = null; UI.perfil = ME.rol; setMe(null); UI.notif = false; location.hash = '#/'; render(); toast('Sesión cerrada.'); return; }
      if (a === 'resetpass') {
        var ru = byId(DB.users, act.getAttribute('data-uid'));
        if (ru && ME.rol === 'jefe' && ru.id !== ME.id && confirm('¿Restablecer la contraseña de ' + ru.nombre + '? Su contraseña actual dejará de funcionar y se generará una temporal.')) { setTemp(ru, 'restablecida'); save(); render(); toast('Contraseña restablecida.'); window.scrollTo(0, 0); }
        return;
      }
      if (a === 'copytemp') { var tp = UI.temp && UI.temp.pass; if (tp && navigator.clipboard) navigator.clipboard.writeText(tp).then(function () { toast('Contraseña copiada.'); }, function () { toast('No se pudo copiar; selecciónela manualmente.'); }); return; }
      if (a === 'closetemp') { UI.temp = null; render(); return; }
      if (a === 'editcat') { UI.editCat = act.getAttribute('data-kid') || null; render(); window.scrollTo(0, 0); return; }
      if (a === 'clearfn') { UI.fn = null; UI.pg = {}; render(); return; }
      if (a === 'clearff') { UI.ff = null; UI.pg = {}; render(); return; }
      if (a === 'clearfc') { UI.fc = null; UI.pg = {}; render(); return; }
      if (a === 'csvcob') { download('cuentas-por-cobrar.csv', [['Factura', 'Empresa emisora', 'Cliente', 'RUT cliente', 'Órdenes', 'Emisión', 'Vencimiento', 'Días vencida', 'Tramo', 'Total', 'Pagado', 'Saldo']].concat(cobranzaListas().list.map(function (fa) { return [fa.numero, emisora(fa.emisoraId).razon, cli(fa.clienteId).nombre, cli(fa.clienteId).rut, fa.otIds.join(' '), isoDia(fa.fecha), isoDia(fa.vence), Math.max(0, diasVencida(fa)), tramoTxt(tramo(fa)), fa.total, pagado(fa), saldo(fa)]; }))); return; }
      if (a === 'catclear') { UI.catq = ''; UI.pg.catalogo = 1; render(); return; }
      if (a === 'addcat') { var kc = byId(DB.catalogo, act.getAttribute('data-cat')); if (kc) agregarCatalogo(act.closest('form'), kc); return; }
      if (a === 'addrow') { var fq = act.closest('form'), tq = document.createElement('tbody'); tq.innerHTML = qrow({}, fq.querySelector('[name=moneda][value=UF]').checked ? 'UF' : 'CLP'); fq.querySelector('[data-qitems]').appendChild(tq.firstChild); recalcPresupuesto(fq); fq.querySelector('[data-qitems] tr:last-child [data-q=desc]').focus(); return; }
      if (a === 'delrow') { var fr = act.closest('form'); act.closest('tr').remove(); recalcPresupuesto(fr); return; }
      if (a === 'editma') { UI.editMa = act.getAttribute('data-mid') ? { lista: act.getAttribute('data-lista'), id: act.getAttribute('data-mid') } : null; render(); var mi = UI.editMa && document.getElementById('ma-' + UI.editMa.lista); if (mi) mi.focus(); return; }
      if (a === 'editpv') { UI.editPv = act.getAttribute('data-pid') || null; render(); return; }
      if (a === 'csvim') { csvInforme(); return; }
      if (a === 'clearim') { UI.im = null; UI.pg = {}; render(); return; }
      if (a === 'editem') { UI.editEm = act.getAttribute('data-eid') || null; render(); window.scrollTo(0, 0); return; }
      if (a === 'showpass') { var pi = act.parentNode.querySelector('input'), sh = pi.type === 'password'; pi.type = sh ? 'text' : 'password'; act.textContent = sh ? 'Ocultar' : 'Mostrar'; act.setAttribute('aria-label', sh ? 'Ocultar contraseña' : 'Mostrar contraseña'); return; }
      if (a === 'notif') { UI.notif = !UI.notif; render(); return; }
      if (a === 'readall') { DB.notifs.forEach(function (n) { if (n.to === ME.id) n.leida = true; }); save(); render(); return; }
      if (a === 'clearf') { UI.f = { estado: '', cliente: '', tecnico: '', q: '' }; render(); return; }
      if (a === 'print') { window.print(); return; }
      if (a === 'csv') { download('ordenes-serteacom.csv', [['Orden', 'Cliente', 'Equipo', 'Serie', 'TAG', 'Servicio', 'Modalidad', 'Estado', 'Técnico', 'Prioridad', 'Creada', 'Plazo', 'Plazo estado', 'Empresa emisora', 'Planta', 'Supervisor', 'OC', 'HES', 'Documentos pendientes', 'Total presupuestado']].concat(filtered().map(function (o) { var q = eq(o.equipoId); return [o.id, cli(o.clienteId).nombre, q.tipo + ' ' + q.marca + ' ' + q.modelo, q.serie, q.tag, svc(o.servicio), o.modalidad, C.ST[o.estado].l, o.tecnicoId ? user(o.tecnicoId).nombre : '', o.prioridad, fmtD(o.creada), fmtD(o.plazoCompromiso), sla(o).t, emisora(o.emisoraId).razon, (planta(o.clienteId, o.plantaId) || {}).nombre || '', (superv(o.clienteId, o.plantaId, o.supervisorId) || {}).nombre || '', docNum(o, 'OC'), docNum(o, 'HES'), docsFaltan(o).join(' '), o.cotizacion ? Math.round(neto(o.cotizacion) * (1 + IVA)) : '']; }))); return; }
      if (a === 'csvlog') { download('bitacora-serteacom.csv', [['Fecha', 'Orden', 'Cliente', 'Usuario', 'Rol', 'Acción', 'Detalle']].concat(allLog().map(function (r) { var u = user(r[1].user); return [new Date(r[1].fecha).toLocaleString('es-CL'), r[0] ? r[0].id : 'General', r[0] ? cli(r[0].clienteId).nombre : '', u.nombre, u.rol, r[1].accion, r[1].detalle]; }))); return; }
    }
    var trb = t.closest('[data-tramo]');
    if (trb) { UI.fc = UI.fc || { cliente: '', emisora: '', tramo: '' }; UI.fc.tramo = UI.fc.tramo === trb.getAttribute('data-tramo') ? '' : trb.getAttribute('data-tramo'); UI.pg = {}; render(); return; }
    var pgb = t.closest('[data-pg]');
    if (pgb) { UI.pg[pgb.getAttribute('data-pg')] = +pgb.getAttribute('data-p'); render(); return; }
    var tab = t.closest('[data-tab]');
    if (tab) { UI.tab[tab.getAttribute('data-id')] = tab.getAttribute('data-tab'); render(); return; }
    var nt = t.closest('[data-notif]');
    if (nt) { var n = byId(DB.notifs, nt.getAttribute('data-notif')); if (n) n.leida = true; UI.notif = false; save(); return; }
    var fc = t.closest('[data-filtercli]');
    if (fc) { UI.f = { estado: '', cliente: fc.getAttribute('data-filtercli'), tecnico: '', q: '' }; location.hash = '#/ordenes'; return; }
    var row = t.closest('[data-href]');
    if (row && !t.closest('a,button,input,select,label')) { goRow(row); return; }
    if (UI.notif && !t.closest('.drop')) { UI.notif = false; render(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { var row = e.target.closest && e.target.closest('tr[data-href]'); if (row) goRow(row); var fc = e.target.closest && e.target.closest('tr[data-filtercli]'); if (fc) fc.click(); }
    if (e.key === 'Escape' && UI.notif) { UI.notif = false; render(); }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.hasAttribute('data-search')) { e.preventDefault(); UI.f.q = f.q.value.trim(); if (location.hash === '#/ordenes') render(); else location.hash = '#/ordenes'; return; }
    if (f.hasAttribute('data-loginform')) { e.preventDefault(); doLogin(f); return; }
    if (f.hasAttribute('data-catform')) { e.preventDefault(); UI.catq = f.q.value.trim(); UI.pg.catalogo = 1; render(); return; }
    if (f.hasAttribute('data-form')) { e.preventDefault(); runForm(f); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'perfil' && t.closest('[data-loginform]')) { setLoginPerfil(t.closest('form'), t.value); return; }
    if (t.hasAttribute('data-filter')) { UI.f[t.getAttribute('data-filter')] = t.value; UI.pg = {}; render(); return; }
    if (t.hasAttribute('data-fgrupo')) { var g = t.getAttribute('data-fgrupo'); UI[g] = UI[g] || {}; UI[g][t.getAttribute('data-fname')] = t.value; UI.pg = {}; render(); return; }
    if (t.hasAttribute('data-facsel')) { UI.fac = UI.fac || {}; UI.fac[t.name] = t.value; UI.fac.sel = []; render(); return; }
    var ffo = t.closest && t.closest('form[data-form=factura]');
    if (ffo) {
      if (t.matches('[data-netoin],[data-ocin],[data-hesin]')) t.setAttribute('data-touched', '');
      if (t.hasAttribute('data-facot')) UI.fac.sel = Array.prototype.filter.call(ffo.querySelectorAll('[data-facot]'), function (c) { return c.checked; }).map(function (c) { return c.value; });
      recalcFactura(ffo);
    }
    if (t.hasAttribute('data-monto') && !montoErr(t.value, '', true) && t.value) { t.value = fmtN(monto(t.value)); return; }
    if (t.hasAttribute('data-pickplanta')) { elegirPlanta(t.form); return; }
    if (t.hasAttribute('data-tieneserie')) { var si = t.form.querySelector('[data-serieinput]'); if (si) si.hidden = t.value === 'no'; return; }
    if (t.hasAttribute('data-check')) {
      var o = getOT(t.getAttribute('data-id')), i = +t.getAttribute('data-check');
      o.checklist[i].ok = t.checked; log(o, t.checked ? 'Tarea completada' : 'Tarea desmarcada', o.checklist[i].item); save(); render(); return;
    }
    if (t.hasAttribute('data-pickrol')) { Array.prototype.forEach.call(document.querySelectorAll('[data-rolfield]'), function (el) { el.hidden = el.getAttribute('data-rolfield') !== t.value; }); return; }
    if (t.hasAttribute('data-garantia')) { var gb = t.form.querySelector('[data-garbox]'); if (gb) gb.hidden = !t.checked; return; }
    if (t.hasAttribute('data-otro')) { var ob = t.form.querySelector('[data-otrobox="' + t.name + '"]'); if (ob) { ob.hidden = t.value !== '__otro'; if (!ob.hidden) ob.focus(); } return; }
    if (t.hasAttribute('data-pickeq')) {
      var box = t.form.querySelector('[data-neweq]'); if (box) box.hidden = t.value !== 'nuevo';
      filtrarOpts(t.form.querySelector('[data-garsel]'), 'data-eq', t.value);
      var op = t.selectedOptions[0], plSel = t.form.querySelector('[data-pickplanta]');
      if (op && op.getAttribute('data-planta') && plSel && !plSel.value) { plSel.value = op.getAttribute('data-planta'); elegirPlanta(t.form); }
      return;
    }
    if (t.hasAttribute('data-pickclient')) {
      filtrarOpts(t.form.querySelector('[data-pickeq]'), 'data-cli', t.value);
      var pe = t.form.querySelector('[data-pickeq]'); if (pe) pe.value = '';
      filtrarOpts(t.form.querySelector('[data-garsel]'), 'data-eq', '');
      filtrarOpts(t.form.querySelector('[data-pickplanta]'), 'data-cli', t.value);
      elegirPlanta(t.form);
      return;
    }
  });
  document.addEventListener('input', function (e) {
    var qf = e.target.closest && e.target.closest('form[data-form=cotizar]');
    if (qf) { recalcPresupuesto(qf); return; }
    var ffi = e.target.closest && e.target.closest('form[data-form=factura]');
    if (ffi) { if (e.target.matches('[data-netoin],[data-ocin],[data-hesin]')) e.target.setAttribute('data-touched', ''); recalcFactura(ffi); return; }
    if (e.target.hasAttribute && e.target.hasAttribute('data-bq')) {
      UI.bq = e.target.value; UI.pg.bitacora = 1; var pos = e.target.selectionStart; render();
      var el = document.querySelector('[data-bq]'); if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    }
  });
  var lastRoute = location.hash;
  window.addEventListener('hashchange', function () {
    UI.notif = false;
    if (location.hash !== lastRoute) UI.temp = null;
    render();
    if (location.hash !== lastRoute) { window.scrollTo(0, 0); lastRoute = location.hash; var m = document.getElementById('main'); if (m) m.focus({ preventScroll: true }); }
  });

  // Validaciones expuestas para reutilizarlas y probarlas desde fuera
  window.OT_VALIDA = { rutValido: rutValido, rutFmt: rutFmt, fechaErr: fechaErr, montoErr: montoErr, monto: monto, ufErr: ufErr, dec: dec, potKW: potKW, obtenerValorUF: obtenerValorUF };
  load();
  render();
  if (UI.aviso) { toast(UI.aviso); UI.aviso = null; }
})();
