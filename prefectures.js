/**
 * 都道府県ゲーム — 公式日本地図データ（prefecture_shapes.js）連携＆
 * 自前耳切り法（Ear Clipping）＋凸多角形統合による完全一致物理ボディ・描画エンジン
 *
 * 面積の小さい順（厳守）:
 *  0: 香川県 (最小)            drop OK
 *  1: 東京都 (+1点)            drop OK
 *  2: 沖縄県 (+3点)            drop OK
 *  3: 滋賀県 (+6点・琵琶湖)     drop OK
 *  4: 京都府 (+10点)           drop OK
 *  5: 愛知県 (+15点)
 *  6: 静岡県 (+21点)
 *  7: 青森県 (+28点)
 *  8: 長野県 (+36点)
 *  9: 岩手県 (+45点)
 * 10: 北海道 (+55点 / 北海道どうしで消滅 +66点)
 */
(function (global) {
  'use strict';

  const DROP_MAX_INDEX = 4; // 落下は香川〜京都の5種類のみ
  const HOKKAIDO_VANISH_SCORE = 66;

  // =========================================================================
  // 1. 11都道府県のメタデータ（色・スコア・縮尺）＋公式GeoJSON由来ジオメトリ結合
  // =========================================================================
  const PREF_META = [
    { index: 0,  name: '香川県', shortName: '香川', region: '四国',   score: 0,  scale: 23, fillTop: '#ffab85', fillBottom: '#f2784b', strokeColor: '#9e3e1b' },
    { index: 1,  name: '東京都', shortName: '東京', region: '関東',   score: 1,  scale: 27, fillTop: '#8cc4ff', fillBottom: '#5193ea', strokeColor: '#25589e' },
    { index: 2,  name: '沖縄県', shortName: '沖縄', region: '沖縄',   score: 3,  scale: 32, fillTop: '#5ee3d7', fillBottom: '#29b9ac', strokeColor: '#14726a' },
    { index: 3,  name: '滋賀県', shortName: '滋賀', region: '近畿',   score: 6,  scale: 36, fillTop: '#ffadd0', fillBottom: '#e876a6', strokeColor: '#9f3b67', hasBiwa: true },
    { index: 4,  name: '京都府', shortName: '京都', region: '近畿',   score: 10, scale: 41, fillTop: '#cbb0ff', fillBottom: '#9b71ed', strokeColor: '#5c3aa6' },
    { index: 5,  name: '愛知県', shortName: '愛知', region: '中部',   score: 15, scale: 48, fillTop: '#ffe070', fillBottom: '#f2b52c', strokeColor: '#9e6d0b' },
    { index: 6,  name: '静岡県', shortName: '静岡', region: '中部',   score: 21, scale: 55, fillTop: '#9ae68c', fillBottom: '#5ec250', strokeColor: '#2d7a24' },
    { index: 7,  name: '青森県', shortName: '青森', region: '東北',   score: 28, scale: 62, fillTop: '#ff96a5', fillBottom: '#eb576d', strokeColor: '#9e283b' },
    { index: 8,  name: '長野県', shortName: '長野', region: '中部',   score: 36, scale: 68, fillTop: '#8fe8b3', fillBottom: '#4bc07e', strokeColor: '#217546' },
    { index: 9,  name: '岩手県', shortName: '岩手', region: '東北',   score: 45, scale: 75, fillTop: '#7be0cc', fillBottom: '#39b098', strokeColor: '#1b6e5d' },
    { index: 10, name: '北海道', shortName: '北海道', region: '北海道', score: 55, scale: 83, fillTop: '#82d4ff', fillBottom: '#3ba5ed', strokeColor: '#1966a3' }
  ];

  const RAW_SHAPES = global.PREFECTURE_SHAPES || [];
  const PREFECTURES = PREF_META.map((meta, idx) => {
    const shape = RAW_SHAPES[idx] || {};
    return Object.assign({}, meta, {
      drawOutline: shape.draw || [],
      physOutline: shape.phys || shape.draw || [],
      labelOffset: shape.label || [0, 0],
      biwaPath: shape.biwa || null
    });
  });

  // =========================================================================
  // 2. 自前アルゴリズム：耳切り法（Ear Clipping）＋凸多角形統合
  //    外部ライブラリ不要で公式地図の凹多角形を厳密な凸パーツ群へ分解する
  // =========================================================================

  function signedAreaCW(pts) {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += (a.x * b.y - b.x * a.y);
    }
    return sum * 0.5;
  }

  function cross2D(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  function pointInTriangleCW(p, a, b, c) {
    const eps = -1e-7;
    return (
      cross2D(a, b, p) >= eps &&
      cross2D(b, c, p) >= eps &&
      cross2D(c, a, p) >= eps
    );
  }

  function triangleQuality(a, b, c) {
    const area2 = Math.abs(cross2D(a, b, c));
    if (area2 < 1e-8) return 0;
    const d1 = Math.hypot(b.x - a.x, b.y - a.y);
    const d2 = Math.hypot(c.x - b.x, c.y - b.y);
    const d3 = Math.hypot(a.x - c.x, a.y - c.y);
    const perimSq = (d1 + d2 + d3) * (d1 + d2 + d3);
    return area2 / (perimSq || 1);
  }

  function earClipTriangulate(rawPts) {
    const pts = rawPts.map((p, idx) => ({ x: p[0], y: p[1], idx }));
    if (signedAreaCW(pts) < 0) {
      pts.reverse();
    }

    const indices = pts.map((_, i) => i);
    const triangles = [];
    let guard = indices.length * indices.length + 100;

    while (indices.length > 3 && guard-- > 0) {
      const n = indices.length;
      let bestEarPos = -1;
      let bestQuality = -1;

      for (let i = 0; i < n; i++) {
        const iPrev = indices[(i - 1 + n) % n];
        const iCurr = indices[i];
        const iNext = indices[(i + 1) % n];
        const a = pts[iPrev];
        const b = pts[iCurr];
        const c = pts[iNext];

        if (cross2D(a, b, c) <= 1e-8) continue;

        let containsOther = false;
        for (let j = 0; j < n; j++) {
          const iTest = indices[j];
          if (iTest === iPrev || iTest === iCurr || iTest === iNext) continue;
          if (pointInTriangleCW(pts[iTest], a, b, c)) {
            containsOther = true;
            break;
          }
        }
        if (containsOther) continue;

        const q = triangleQuality(a, b, c);
        if (q > bestQuality) {
          bestQuality = q;
          bestEarPos = i;
        }
      }

      if (bestEarPos === -1) {
        bestEarPos = 0;
      }

      const nNow = indices.length;
      const iPrev = indices[(bestEarPos - 1 + nNow) % nNow];
      const iCurr = indices[bestEarPos];
      const iNext = indices[(bestEarPos + 1) % nNow];

      if (Math.abs(cross2D(pts[iPrev], pts[iCurr], pts[iNext])) > 1e-8) {
        triangles.push([iPrev, iCurr, iNext]);
      }
      indices.splice(bestEarPos, 1);
    }

    if (indices.length === 3) {
      const [i0, i1, i2] = indices;
      if (Math.abs(cross2D(pts[i0], pts[i1], pts[i2])) > 1e-8) {
        triangles.push([i0, i1, i2]);
      }
    }

    return { pts, triangles };
  }

  function isStrictlyConvexCW(polyIndices, pts) {
    const n = polyIndices.length;
    if (n < 3) return false;
    for (let i = 0; i < n; i++) {
      const a = pts[polyIndices[i]];
      const b = pts[polyIndices[(i + 1) % n]];
      const c = pts[polyIndices[(i + 2) % n]];
      if (cross2D(a, b, c) <= 1e-7) return false;
    }
    return true;
  }

  function buildConvexDecomposition(outline) {
    const { pts, triangles } = earClipTriangulate(outline);
    const polys = triangles.map((t) => t.slice());

    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let i = 0; i < polys.length; i++) {
        const p1 = polys[i];
        for (let j = i + 1; j < polys.length; j++) {
          const p2 = polys[j];
          if (p1.length + p2.length - 2 > 8) continue;

          for (let e1 = 0; e1 < p1.length; e1++) {
            const u = p1[e1];
            const v = p1[(e1 + 1) % p1.length];
            for (let e2 = 0; e2 < p2.length; e2++) {
              if (p2[e2] === v && p2[(e2 + 1) % p2.length] === u) {
                const candidate = [];
                for (let k = 0; k <= e1; k++) candidate.push(p1[k]);
                for (let k = 2; k < p2.length; k++) {
                  candidate.push(p2[(e2 + k) % p2.length]);
                }
                for (let k = e1 + 1; k < p1.length; k++) candidate.push(p1[k]);

                if (isStrictlyConvexCW(candidate, pts)) {
                  polys[i] = candidate;
                  polys.splice(j, 1);
                  merged = true;
                  break outer;
                }
              }
            }
          }
        }
      }
    }

    return polys.map((idxList) => idxList.map((idx) => [pts[idx].x, pts[idx].y]));
  }

  // 各都道府県の凸分解パーツ・面積加重重心(comNorm)・厳密バウンズを事前計算
  PREFECTURES.forEach((pref) => {
    pref.convexParts = buildConvexDecomposition(pref.physOutline);

    let totalArea = 0;
    let sumCx = 0;
    let sumCy = 0;
    pref.convexParts.forEach((poly) => {
      let a2 = 0;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < poly.length; i++) {
        const p0 = poly[i];
        const p1 = poly[(i + 1) % poly.length];
        const cr = p0[0] * p1[1] - p1[0] * p0[1];
        a2 += cr;
        cx += (p0[0] + p1[0]) * cr;
        cy += (p0[1] + p1[1]) * cr;
      }
      const area = Math.abs(a2) * 0.5;
      if (Math.abs(a2) > 1e-8) {
        totalArea += area;
        sumCx += (cx / (3 * a2)) * area;
        sumCy += (cy / (3 * a2)) * area;
      }
    });

    pref.comNorm = totalArea > 1e-8
      ? { x: sumCx / totalArea, y: sumCy / totalArea }
      : { x: 0, y: 0 };

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const allPts = pref.drawOutline.concat(pref.physOutline);
    allPts.forEach(([x, y]) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    });

    pref.normBounds = {
      minX, maxX, minY, maxY,
      width: maxX - minX,
      height: maxY - minY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2
    };

    pref.relBoundsPx = {
      minX: (minX - pref.comNorm.x) * pref.scale,
      maxX: (maxX - pref.comNorm.x) * pref.scale,
      minY: (minY - pref.comNorm.y) * pref.scale,
      maxY: (maxY - pref.comNorm.y) * pref.scale
    };
    pref.halfWidthPx = Math.max(Math.abs(pref.relBoundsPx.minX), Math.abs(pref.relBoundsPx.maxX));
    pref.halfHeightPx = Math.max(Math.abs(pref.relBoundsPx.minY), Math.abs(pref.relBoundsPx.maxY));
  });

  // =========================================================================
  // 3. 見た目と1pxもズレない Matter.js 複合ボディ生成
  // =========================================================================

  let nextPrefBodyUid = 1;

  function createPrefectureBody(prefIndex, spawnX, spawnY, extraProps) {
    const pref = PREFECTURES[prefIndex];
    const scale = pref.scale;
    const subParts = [];

    const partPhysicsOpts = {
      friction: 0.45,
      frictionStatic: 0.6,
      restitution: 0.1,
      density: 0.002,
      slop: 0.01
    };

    for (let i = 0; i < pref.convexParts.length; i++) {
      const verts = pref.convexParts[i].map(([nx, ny]) => ({
        x: nx * scale,
        y: ny * scale
      }));
      Matter.Vertices.clockwiseSort(verts);
      const centre = Matter.Vertices.centre(verts);
      const part = Matter.Body.create(
        Object.assign(
          {
            position: { x: centre.x, y: centre.y },
            vertices: verts
          },
          partPhysicsOpts
        )
      );
      subParts.push(part);
    }

    const compound = Matter.Body.create({
      parts: subParts,
      friction: 0.45,
      frictionStatic: 0.6,
      frictionAir: 0.008,
      restitution: 0.1,
      slop: 0.01,
      label: 'pref_' + prefIndex
    });

    // compound.position は同一正規化座標系における物理ボディの正確な合成重心
    const prefOffset = {
      x: -compound.position.x,
      y: -compound.position.y
    };

    Matter.Body.setPosition(compound, { x: spawnX, y: spawnY });

    compound.isPrefecture = true;
    compound.prefIndex = prefIndex;
    compound.prefUid = nextPrefBodyUid++;
    compound.prefOffset = prefOffset;
    compound.merged = false;
    compound.spawnedAt = performance.now();
    compound.isAttackDrop = !!(extraProps && extraProps.isAttackDrop);

    return compound;
  }

  // =========================================================================
  // 4. 描画エンジン（高精細公式海岸線・琵琶湖・常に水平な県名ラベル）
  // =========================================================================

  function traceExactPolygon(ctx, points, scale) {
    if (!points || points.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(points[0][0] * scale, points[0][1] * scale);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i][0] * scale, points[i][1] * scale);
    }
    ctx.closePath();
  }

  function drawPrefectureBody(ctx, body, opts) {
    const pref = PREFECTURES[body.prefIndex];
    const scale = pref.scale;
    const isAttack = !!(opts && opts.isAttack);
    const isDanger = !!(opts && opts.isDanger);

    // 1. 高精細公式地図シルエット（物理ボディの重心・回転・オフセットと0px同期）
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    ctx.translate(body.prefOffset.x, body.prefOffset.y);

    drawPrefectureMapGraphic(ctx, body.prefIndex, {
      scale: scale,
      isAttack: isAttack,
      isDanger: isDanger,
      lineWidth: 1.5
    });
    ctx.restore();

    // 2. 県名ラベル（回転しても常に水平・読みやすい向きでポリゴン最深内点へ表示）
    const lxLocal = pref.labelOffset[0] * scale + body.prefOffset.x;
    const lyLocal = pref.labelOffset[1] * scale + body.prefOffset.y;
    const cos = Math.cos(body.angle);
    const sin = Math.sin(body.angle);
    const worldLabelX = body.position.x + lxLocal * cos - lyLocal * sin;
    const worldLabelY = body.position.y + lxLocal * sin + lyLocal * cos;

    drawHorizontalLabel(ctx, pref.shortName, worldLabelX, worldLabelY, scale);
  }

  function drawPrefectureMapGraphic(ctx, prefIndex, opts) {
    const pref = PREFECTURES[prefIndex];
    const scale = (opts && opts.scale) || pref.scale;
    const lineWidth = (opts && opts.lineWidth) || 1.5;
    const isAttack = !!(opts && opts.isAttack);
    const isDanger = !!(opts && opts.isDanger);

    traceExactPolygon(ctx, pref.drawOutline, scale);

    const grad = ctx.createLinearGradient(0, -scale, 0, scale);
    grad.addColorStop(0, pref.fillTop);
    grad.addColorStop(1, pref.fillBottom);
    ctx.fillStyle = grad;
    ctx.fill();

    // クリップ内側のみ描画（当たり判定の外へ1pxも膨らませない）
    ctx.save();
    ctx.clip();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.beginPath();
    ctx.ellipse(0, -scale * 0.52, scale * 1.0, scale * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // 滋賀県：実座標投影による本物の琵琶湖（北湖・琵琶湖大橋くびれ・南湖）
    if (pref.hasBiwa && pref.biwaPath) {
      traceExactPolygon(ctx, pref.biwaPath, scale);
      const biwaGrad = ctx.createLinearGradient(0, -scale * 0.60, 0, scale * 0.65);
      biwaGrad.addColorStop(0, '#6ed0ff');
      biwaGrad.addColorStop(1, '#2692e0');
      ctx.fillStyle = biwaGrad;
      ctx.fill();
      ctx.lineWidth = Math.max(0.8, scale * 0.028);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();
    }

    traceExactPolygon(ctx, pref.drawOutline, scale);
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth * 2.0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.stroke();

    ctx.restore();

    // 繊細な 1.5px 境界線
    traceExactPolygon(ctx, pref.drawOutline, scale);
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = isAttack ? '#e53935' : (isDanger ? '#d9480f' : pref.strokeColor);
    ctx.stroke();
  }

  function drawHorizontalLabel(ctx, text, x, y, scale) {
    const fontSize = Math.max(10, Math.min(18, Math.round(scale * 0.32)));
    ctx.save();
    ctx.font = '900 ' + fontSize + 'px "Hiragino Maru Gothic ProN", "Yu Gothic UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.6, fontSize * 0.24);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = '#342215';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function drawHeldPrefecture(ctx, prefIndex, x, y) {
    const pref = PREFECTURES[prefIndex];
    const ox = -pref.comNorm.x * pref.scale;
    const oy = -pref.comNorm.y * pref.scale;
    ctx.save();
    ctx.translate(x + ox, y + oy);
    drawPrefectureMapGraphic(ctx, prefIndex, {
      scale: pref.scale,
      lineWidth: 1.5
    });
    drawHorizontalLabel(
      ctx,
      pref.shortName,
      pref.labelOffset[0] * pref.scale,
      pref.labelOffset[1] * pref.scale,
      pref.scale
    );
    ctx.restore();
  }

  function drawPrefectureThumbnail(ctx, prefIndex, cx, cy, boxSize, opts) {
    const pref = PREFECTURES[prefIndex];
    const maxDim = Math.max(pref.normBounds.width, pref.normBounds.height) || 2;
    const scale = (boxSize * 0.88) / maxDim;
    const showLabel = !!(opts && opts.showLabel);

    ctx.save();
    ctx.translate(cx - pref.normBounds.cx * scale, cy - pref.normBounds.cy * scale);
    drawPrefectureMapGraphic(ctx, prefIndex, {
      scale: scale,
      lineWidth: Math.max(0.85, Math.min(1.5, scale * 0.045))
    });
    if (showLabel && scale >= 16) {
      drawHorizontalLabel(
        ctx,
        pref.shortName,
        pref.labelOffset[0] * scale,
        pref.labelOffset[1] * scale,
        scale
      );
    }
    ctx.restore();
  }

  global.PrefectureData = {
    PREFECTURES,
    DROP_MAX_INDEX,
    HOKKAIDO_VANISH_SCORE,
    createPrefectureBody,
    drawPrefectureBody,
    drawPrefectureMapGraphic,
    drawHeldPrefecture,
    drawPrefectureThumbnail
  };
})(window);
