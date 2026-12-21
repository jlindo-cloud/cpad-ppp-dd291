-- Datos maestros iniciales (sin datos personales)
-- v1.2.0: la categoría del peón se llama PEON, como en las boletas de la empresa (antes AYUDANTE)
UPDATE categoria SET nombre = 'PEON' WHERE nombre = 'AYUDANTE' AND NOT EXISTS (SELECT 1 FROM categoria WHERE nombre = 'PEON');
INSERT INTO categoria (nombre) VALUES ('CAPATAZ'), ('OPERARIO'), ('OFICIAL'), ('PEON')
  ON CONFLICT (nombre) DO NOTHING;

INSERT INTO especialidad (nombre) VALUES ('ELECTRICIDAD'), ('ACERO'), ('ENCOFRADO'), ('CONCRETO')
  ON CONFLICT (nombre) DO NOTHING;

INSERT INTO obra (codigo, nombre, direccion, distrito)
VALUES ('IE0159', 'Paquete 02 - I.E. N.° 0159 Glorioso 10 de Octubre',
        'Jr. Peñón Mza. B12 Lote 01, A.H. 10 de Octubre', 'San Juan de Lurigancho')
  ON CONFLICT (codigo) DO NOTHING;

-- Jornales y parámetros de cálculo, tomados de las boletas pagadas por COEZ (semana 30 de 2026).
-- Corresponden a la tabla de la convención colectiva 2024-2025 (operario 86,80 · oficial 68,10 · peón 61,30;
-- BUC 32 % operario y 30 % oficial y peón), que la empresa decidió mantener.
INSERT INTO jornal_categoria (categoria_id, vigente_desde, jornal, pct_buc, valor_hora_extra)
SELECT c.id, DATE '2026-01-01', v.jornal, v.buc, v.he
  FROM (VALUES ('OPERARIO', 86.80, 32, 21.18), ('OFICIAL', 68.10, 30, 16.60)) AS v(cat, jornal, buc, he)
  JOIN categoria c ON c.nombre = v.cat
ON CONFLICT DO NOTHING;
INSERT INTO parametro_planilla VALUES (DATE '2026-01-01', 8.60, 40, 210, 9, 10, 15, 13, 9, 1.55, 1.55)
ON CONFLICT DO NOTHING;

-- Sueldo semanal y tarifa de hora extra que paga COEZ (confirmados por la empresa; las horas extras de la
-- semana 30 se pagaron a S/ 18,00 el operario y S/ 16,00 el oficial; capataz S/ 20,00 y peón S/ 14,00).
INSERT INTO pago_categoria (categoria_id, vigente_desde, sueldo_semanal, tarifa_hora_extra)
SELECT c.id, DATE '2026-01-01', v.sueldo, v.tarifa
  FROM (VALUES ('CAPATAZ', 1200.00, 20.00::numeric), ('OPERARIO', 950.00, 18.00), ('OFICIAL', 800.00, 16.00), ('PEON', 600.00, 14.00::numeric)) AS v(cat, sueldo, tarifa)
  JOIN categoria c ON c.nombre = v.cat
ON CONFLICT DO NOTHING;
-- Semana 9: tarifas de hora extra de capataz y peón (para bases ya creadas)
UPDATE pago_categoria g SET tarifa_hora_extra = v.tarifa
  FROM (VALUES ('CAPATAZ', 20.00), ('PEON', 14.00)) AS v(cat, tarifa), categoria c
 WHERE c.nombre = v.cat AND g.categoria_id = c.id AND g.vigente_desde = DATE '2026-01-01' AND g.tarifa_hora_extra IS NULL;

-- Semana 9: peón (categoría PEON) con el jornal de la misma tabla y su hora extra de S/ 14,00
INSERT INTO jornal_categoria (categoria_id, vigente_desde, jornal, pct_buc, valor_hora_extra)
SELECT c.id, DATE '2026-01-01', 61.30, 30, 14.00 FROM categoria c WHERE c.nombre = 'PEON'
ON CONFLICT DO NOTHING;

-- Semana 9: el capataz no figura en la tabla del convenio; su boleta se desglosa con el jornal del operario
-- y el pago real (S/ 1 200 semanales) se cuadra con el dominical o con adelantos
INSERT INTO jornal_categoria (categoria_id, vigente_desde, jornal, pct_buc, valor_hora_extra)
SELECT c.id, DATE '2026-01-01', 86.80, 32, 21.18 FROM categoria c WHERE c.nombre = 'CAPATAZ'
ON CONFLICT DO NOTHING;

-- Sprint 4: datos del empleador que imprime la boleta (tomados de las boletas emitidas por la empresa)
INSERT INTO empresa (id, razon_social, ruc, direccion, representante, cargo_representante)
VALUES (1, 'COEZ PERU EIRL', '20613182889', 'OTR.LA PLANICIE MZA. CU6 LOTE. 5A A.H. JICAMARCA ANEXO 22 LIMA - LIMA - SAN JUAN DE LURIGANCHO',
        'ESLIN SAFRA PICON', 'GERENTE GENERAL')
ON CONFLICT (id) DO NOTHING;
UPDATE obra SET centro_costo = 'IE 0159 GLORIOSO 10 DE OCTUBRE' WHERE codigo = 'IE0159' AND centro_costo IS NULL;
-- Numeración de semanas de la obra: la semana del 28/09/2026 es la semana 30 (boletas de la empresa)
UPDATE obra SET semana_base = '2026-03-09' WHERE codigo = 'IE0159' AND semana_base IS NULL;

-- Sprint 6 · HU18: tasas SBS 2026 (aporte 10 %, prima de seguros 1,37 %, comisión sobre flujo por AFP)
INSERT INTO tasa_afp (afp, vigente_desde, aporte, prima, comision_flujo, rma)
SELECT v.afp, v.desde, 10.00, 1.37, v.flujo, v.rma
  FROM (VALUES ('HABITAT', 1.47), ('INTEGRA', 1.55), ('PRIMA', 1.60), ('PROFUTURO', 1.69)) AS a(afp, flujo)
  CROSS JOIN (VALUES (DATE '2026-07-01', 12672.65), (DATE '2026-12-01', 12732.70)) AS r(desde, rma)
  CROSS JOIN LATERAL (SELECT a.afp, r.desde, a.flujo, r.rma) v
ON CONFLICT DO NOTHING;
-- UIT 2026 (S/ 5 500) y RMV: S/ 1 130 hasta setiembre; S/ 1 230 desde el 01/10/2026 (D. S. 015-2026-TR)
INSERT INTO parametro_empleado (vigente_desde, uit, rmv, pct_essalud, pct_bonif_extra, pct_onp, pct_asig_familiar) VALUES
  ('2026-01-01', 5500, 1130, 9, 9, 13, 10),
  ('2026-10-01', 5500, 1230, 9, 9, 13, 10)
ON CONFLICT DO NOTHING;
