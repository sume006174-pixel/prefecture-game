/**
 * 都道府県ゲーム — 11都道府県データ・地図シルエット・凸多角形複合ボディ・描画エンジン
 *
 * 面積の小さい順（厳守）:
 *  0: 香川県 (最小)           drop OK
 *  1: 東京都 (+1点)           drop OK
 *  2: 沖縄県 (+3点)           drop OK
 *  3: 滋賀県 (+6点・琵琶湖)    drop OK
 *  4: 京都府 (+10点)          drop OK
 *  5: 愛知県 (+15点)
 *  6: 静岡県 (+21点)
 *  7: 青森県 (+28点)
 *  8: 長野県 (+36点)
 *  9: 岩手県 (+45点)
 * 10: 北海道 (+55点 / 北海道どうしで消滅 +66点)
 */
(function (global) {
  'use strict';

  const DROP_MAX_INDEX = 4; // 落ちるのは 0(香川)〜4(京都) の5種類のみ
  const HOKKAIDO_VANISH_SCORE = 66;

  // 各都道府県の正規化シルエット（概ね -1.0〜+1.0 の範囲）と
  // poly-decomp不要の凸多角形パーツ群（1〜3個の凸ポリゴン）
  const PREFECTURES = [
    // 0: 香川県（四国・温かみのあるオレンジピーチ）— 瀬戸内海へ湾曲する三日月シルエット
    {
      index: 0,
      name: '香川県',
      shortName: '香川',
      region: '四国',
      score: 0,
      scale: 20,
      fillTop: '#ffb38f',
      fillBottom: '#ff875c',
      strokeDark: '#c95c36',
      faceOffset: [0.02, 0.08],
      labelOffset: [0.02, 0.34],
      faceScale: 0.72,
      labelScale: 0.50,
      drawPath: [
        [-0.95, 0.22], [-0.88, -0.18], [-0.62, -0.32], [-0.34, -0.18],
        [-0.08, -0.36], [0.16, -0.44], [0.44, -0.26], [0.76, -0.32],
        [0.98, -0.06], [0.90, 0.34], [0.56, 0.48], [0.14, 0.56],
        [-0.36, 0.54], [-0.74, 0.46]
      ],
      hullParts: [
        [[-0.94, 0.22], [-0.86, -0.18], [-0.60, -0.30], [0.10, -0.32], [0.14, 0.54], [-0.72, 0.46]],
        [[-0.08, -0.34], [0.18, -0.42], [0.76, -0.30], [0.96, -0.04], [0.88, 0.34], [0.12, 0.54]]
      ]
    },

    // 1: 東京都（関東・さわやかスカイブルー）— 奥多摩から23区へ東西に広がるシルエット
    {
      index: 1,
      name: '東京都',
      shortName: '東京',
      region: '関東',
      score: 1,
      scale: 24,
      fillTop: '#96c8ff',
      fillBottom: '#65a4f5',
      strokeDark: '#356eb8',
      faceOffset: [0.14, 0.02],
      labelOffset: [0.10, 0.28],
      faceScale: 0.68,
      labelScale: 0.46,
      drawPath: [
        [-1.02, -0.18], [-0.76, -0.46], [-0.36, -0.36], [0.02, -0.24],
        [0.42, -0.42], [0.82, -0.36], [1.02, -0.08], [0.96, 0.26],
        [0.68, 0.46], [0.40, 0.26], [0.08, 0.46], [-0.34, 0.40],
        [-0.70, 0.24], [-0.94, 0.08]
      ],
      hullParts: [
        [[-1.00, -0.16], [-0.76, -0.44], [-0.32, -0.34], [0.12, -0.22], [0.08, 0.44], [-0.70, 0.24]],
        [[-0.02, -0.24], [0.42, -0.42], [0.82, -0.36], [1.00, -0.06], [0.94, 0.26], [0.66, 0.44], [0.06, 0.44]]
      ]
    },

    // 2: 沖縄県（沖縄・トロピカルターコイズ）— 沖縄本島（本部半島＋那覇の南西尾根）
    {
      index: 2,
      name: '沖縄県',
      shortName: '沖縄',
      region: '沖縄',
      score: 3,
      scale: 29,
      fillTop: '#68e8dc',
      fillBottom: '#33c4b7',
      strokeDark: '#1b857c',
      faceOffset: [-0.02, 0.04],
      labelOffset: [-0.04, 0.30],
      faceScale: 0.66,
      labelScale: 0.44,
      drawPath: [
        [0.52, -0.96], [0.76, -0.82], [0.68, -0.44], [0.44, -0.12],
        [0.34, 0.16], [0.22, 0.44], [-0.08, 0.78], [-0.42, 0.98],
        [-0.72, 0.88], [-0.66, 0.52], [-0.36, 0.24], [-0.28, -0.04],
        [-0.66, -0.18], [-0.64, -0.44], [-0.20, -0.48], [0.16, -0.74]
      ],
      hullParts: [
        [[0.52, -0.94], [0.74, -0.80], [0.66, -0.42], [0.34, 0.08], [-0.62, -0.18], [-0.60, -0.44], [0.14, -0.74]],
        [[-0.28, -0.10], [0.34, 0.04], [0.22, 0.44], [-0.10, 0.78], [-0.42, 0.96], [-0.70, 0.86], [-0.64, 0.50]]
      ]
    },

    // 3: 滋賀県（近畿・さくらピンク＋中央に琵琶湖！）
    {
      index: 3,
      name: '滋賀県',
      shortName: '滋賀',
      region: '近畿',
      score: 6,
      scale: 34,
      fillTop: '#ffb3d1',
      fillBottom: '#ef7fae',
      strokeDark: '#b84b7a',
      hasBiwa: true,
      faceOffset: [0.02, -0.12],
      labelOffset: [0.02, 0.34],
      faceScale: 0.68,
      labelScale: 0.42,
      drawPath: [
        [-0.22, -0.94], [0.22, -0.92], [0.58, -0.66], [0.76, -0.22],
        [0.72, 0.24], [0.84, 0.62], [0.54, 0.92], [0.06, 0.96],
        [-0.44, 0.82], [-0.74, 0.52], [-0.76, 0.08], [-0.68, -0.42],
        [-0.50, -0.78]
      ],
      // 琵琶湖のシルエット（中央の瓢箪〜逆さ梨型）
      biwaPath: [
        [0.06, -0.56], [0.26, -0.44], [0.32, -0.16], [0.22, 0.14],
        [0.04, 0.34], [-0.04, 0.56], [-0.22, 0.54], [-0.26, 0.30],
        [-0.20, 0.06], [-0.30, -0.18], [-0.18, -0.46]
      ],
      hullParts: [
        [[-0.22, -0.92], [0.22, -0.90], [0.58, -0.64], [0.74, -0.20], [0.70, 0.16], [-0.74, 0.08], [-0.66, -0.44], [-0.48, -0.78]],
        [[-0.74, 0.06], [0.72, 0.14], [0.82, 0.60], [0.54, 0.90], [0.06, 0.94], [-0.44, 0.80], [-0.72, 0.50]]
      ]
    },

    // 4: 京都府（近畿・パステルラベンダー）— 丹後半島から南山城へ斜めに伸びる形
    {
      index: 4,
      name: '京都府',
      shortName: '京都',
      region: '近畿',
      score: 10,
      scale: 39,
      fillTop: '#cfb3ff',
      fillBottom: '#a67ef5',
      strokeDark: '#6c49b8',
      faceOffset: [0.06, 0.08],
      labelOffset: [0.10, 0.36],
      faceScale: 0.66,
      labelScale: 0.40,
      drawPath: [
        [-0.64, -0.96], [-0.26, -0.90], [-0.18, -0.56], [0.18, -0.46],
        [0.36, -0.16], [0.64, 0.06], [0.76, 0.48], [0.62, 0.88],
        [0.24, 0.96], [-0.04, 0.72], [-0.18, 0.34], [-0.52, 0.12],
        [-0.78, -0.16], [-0.84, -0.62]
      ],
      hullParts: [
        [[-0.64, -0.94], [-0.26, -0.88], [0.18, -0.44], [0.34, -0.12], [-0.50, 0.12], [-0.78, -0.16], [-0.82, -0.62]],
        [[-0.22, -0.22], [0.36, -0.14], [0.64, 0.06], [0.74, 0.48], [0.60, 0.86], [0.24, 0.94], [-0.06, 0.70], [-0.20, 0.30]]
      ]
    },

    // 5: 愛知県（中部・サニーレモンイエロー）— 知多半島＆渥美半島のカニ爪シルエット
    {
      index: 5,
      name: '愛知県',
      shortName: '愛知',
      region: '中部',
      score: 15,
      scale: 46,
      fillTop: '#ffe37a',
      fillBottom: '#f7be38',
      strokeDark: '#b87f12',
      faceOffset: [-0.02, -0.24],
      labelOffset: [-0.02, 0.02],
      faceScale: 0.66,
      labelScale: 0.38,
      drawPath: [
        [-0.76, -0.64], [-0.24, -0.84], [0.46, -0.78], [0.88, -0.46],
        [0.94, 0.04], [0.74, 0.46], [0.34, 0.82], [0.06, 0.88],
        [0.02, 0.62], [0.36, 0.44], [0.42, 0.22], [0.06, 0.18],
        [-0.14, 0.48], [-0.24, 0.82], [-0.50, 0.80], [-0.56, 0.36],
        [-0.76, 0.16], [-0.90, -0.26]
      ],
      hullParts: [
        // 北部メイン（尾張・三河）
        [[-0.76, -0.62], [-0.24, -0.82], [0.46, -0.76], [0.88, -0.44], [0.92, 0.04], [0.44, 0.24], [-0.74, 0.16], [-0.88, -0.26]],
        // 知多半島（南西）
        [[-0.56, 0.08], [-0.14, 0.12], [-0.14, 0.48], [-0.24, 0.80], [-0.48, 0.78], [-0.56, 0.36]],
        // 渥美半島（南東）
        [[0.40, 0.12], [0.88, 0.04], [0.72, 0.46], [0.34, 0.80], [0.06, 0.86], [0.04, 0.62]]
      ]
    },

    // 6: 静岡県（中部・お茶の抹茶グリーン）— 駿河湾を囲む金魚型＆伊豆半島
    {
      index: 6,
      name: '静岡県',
      shortName: '静岡',
      region: '中部',
      score: 21,
      scale: 52,
      fillTop: '#a0ea92',
      fillBottom: '#69c95b',
      strokeDark: '#368a2c',
      faceOffset: [-0.24, -0.14],
      labelOffset: [-0.24, 0.14],
      faceScale: 0.64,
      labelScale: 0.36,
      drawPath: [
        [-0.98, 0.14], [-0.92, -0.28], [-0.52, -0.56], [-0.04, -0.64],
        [0.44, -0.48], [0.84, -0.34], [0.98, -0.02], [0.86, 0.46],
        [0.64, 0.76], [0.44, 0.64], [0.46, 0.22], [0.32, -0.02],
        [0.02, 0.20], [-0.20, 0.56], [-0.58, 0.48], [-0.86, 0.38]
      ],
      hullParts: [
        // 遠州・駿河メインボディ
        [[-0.96, 0.14], [-0.90, -0.28], [-0.52, -0.54], [-0.04, -0.62], [0.44, -0.46], [0.42, 0.02], [-0.20, 0.54], [-0.84, 0.38]],
        // 伊豆半島（南東へ突き出し）
        [[0.34, -0.44], [0.84, -0.32], [0.96, -0.02], [0.84, 0.46], [0.64, 0.74], [0.44, 0.62], [0.44, 0.14]]
      ]
    },

    // 7: 青森県（東北・りんごコーラルレッド）— 津軽半島＆下北半島のまさかり形
    {
      index: 7,
      name: '青森県',
      shortName: '青森',
      region: '東北',
      score: 28,
      scale: 59,
      fillTop: '#ff99a8',
      fillBottom: '#f25f75',
      strokeDark: '#b33247',
      faceOffset: [-0.02, 0.30],
      labelOffset: [-0.02, 0.56],
      faceScale: 0.62,
      labelScale: 0.34,
      drawPath: [
        [-0.86, 0.52], [-0.90, 0.08], [-0.64, -0.06], [-0.66, -0.52],
        [-0.46, -0.78], [-0.26, -0.62], [-0.24, -0.10], [0.06, -0.02],
        [0.32, -0.14], [0.36, -0.54], [0.10, -0.64], [0.18, -0.88],
        [0.64, -0.86], [0.76, -0.52], [0.58, -0.10], [0.84, 0.24],
        [0.92, 0.64], [0.56, 0.80], [0.06, 0.76], [-0.50, 0.76]
      ],
      hullParts: [
        // 南部ベース（弘前〜八戸）
        [[-0.86, 0.52], [-0.88, 0.08], [-0.58, -0.08], [0.60, -0.10], [0.84, 0.24], [0.90, 0.64], [0.56, 0.78], [-0.50, 0.76]],
        // 津軽半島（北西）
        [[-0.64, -0.04], [-0.66, -0.52], [-0.46, -0.76], [-0.26, -0.60], [-0.24, -0.04]],
        // 下北半島・まさかり（北東）
        [[0.32, -0.10], [0.10, -0.64], [0.18, -0.86], [0.64, -0.84], [0.74, -0.52], [0.58, -0.08]]
      ]
    },

    // 8: 長野県（中部・アルプスジェイドミント）— 南北に長い信州シルエット
    {
      index: 8,
      name: '長野県',
      shortName: '長野',
      region: '中部',
      score: 36,
      scale: 65,
      fillTop: '#95ebb8',
      fillBottom: '#57c988',
      strokeDark: '#2a8552',
      faceOffset: [0.02, -0.04],
      labelOffset: [0.00, 0.24],
      faceScale: 0.60,
      labelScale: 0.32,
      drawPath: [
        [0.06, -0.98], [0.46, -0.88], [0.56, -0.46], [0.74, -0.08],
        [0.64, 0.34], [0.34, 0.54], [0.06, 0.96], [-0.34, 0.94],
        [-0.60, 0.60], [-0.56, 0.18], [-0.68, -0.20], [-0.52, -0.64],
        [-0.22, -0.84]
      ],
      hullParts: [
        [[0.06, -0.96], [0.46, -0.86], [0.56, -0.46], [0.72, -0.08], [0.62, 0.24], [-0.56, 0.16], [-0.66, -0.20], [-0.50, -0.62]],
        [[-0.56, 0.10], [0.64, 0.18], [0.62, 0.34], [0.34, 0.54], [0.06, 0.94], [-0.34, 0.92], [-0.58, 0.58]]
      ]
    },

    // 9: 岩手県（東北・フォレストティール）— どっしり縦長の三陸盾シルエット
    {
      index: 9,
      name: '岩手県',
      shortName: '岩手',
      region: '東北',
      score: 45,
      scale: 73,
      fillTop: '#84e3d0',
      fillBottom: '#42b8a1',
      strokeDark: '#207a69',
      faceOffset: [0.00, -0.06],
      labelOffset: [0.00, 0.22],
      faceScale: 0.58,
      labelScale: 0.30,
      drawPath: [
        [-0.24, -0.96], [0.24, -0.94], [0.56, -0.68], [0.72, -0.20],
        [0.78, 0.16], [0.66, 0.54], [0.46, 0.88], [0.06, 0.96],
        [-0.42, 0.86], [-0.68, 0.54], [-0.70, 0.04], [-0.62, -0.48],
        [-0.50, -0.82]
      ],
      hullParts: [
        [[-0.24, -0.94], [0.24, -0.92], [0.56, -0.66], [0.72, -0.18], [0.76, 0.16], [-0.68, 0.04], [-0.60, -0.48], [-0.48, -0.80]],
        [[-0.68, 0.02], [0.76, 0.14], [0.66, 0.54], [0.46, 0.86], [0.06, 0.94], [-0.42, 0.84], [-0.66, 0.52]]
      ]
    },

    // 10: 北海道（北海道・爽快スカイシアン）— 宗谷・知床・襟裳・渡島半島の王道シルエット
    {
      index: 10,
      name: '北海道',
      shortName: '北海道',
      region: '北海道',
      score: 55,
      scale: 82,
      fillTop: '#88d9ff',
      fillBottom: '#43aef5',
      strokeDark: '#1c72b5',
      faceOffset: [0.04, -0.02],
      labelOffset: [0.04, 0.24],
      faceScale: 0.56,
      labelScale: 0.28,
      drawPath: [
        [-0.14, -0.98], [0.08, -0.68], [0.46, -0.40], [0.86, -0.48],
        [0.98, -0.32], [0.80, -0.16], [0.98, -0.04], [0.84, 0.14],
        [0.48, 0.22], [0.34, 0.52], [0.18, 0.68], [-0.04, 0.42],
        [-0.30, 0.42], [-0.46, 0.64], [-0.62, 0.96], [-0.88, 0.90],
        [-0.94, 0.60], [-0.72, 0.36], [-0.82, 0.14], [-0.52, -0.02],
        [-0.36, -0.36], [-0.30, -0.78]
      ],
      hullParts: [
        // 中央本体（宗谷〜旭川〜襟裳）
        [[-0.14, -0.96], [0.08, -0.66], [0.48, -0.38], [0.48, 0.22], [0.18, 0.66], [-0.30, 0.40], [-0.52, -0.02], [-0.34, -0.74]],
        // 東部ウイング（知床・根室・釧路）
        [[0.36, -0.38], [0.86, -0.46], [0.96, -0.30], [0.96, -0.04], [0.82, 0.14], [0.42, 0.22]],
        // 南西・渡島半島（函館・松前）
        [[-0.50, 0.00], [-0.26, 0.38], [-0.46, 0.64], [-0.62, 0.94], [-0.86, 0.88], [-0.92, 0.58], [-0.80, 0.14]]
      ]
    }
  ];

  // 各都道府県のバウンディング情報を事前計算（左右壁クランプやプレビュー縮尺用）
  PREFECTURES.forEach((pref) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pref.drawPath.forEach(([x, y]) => {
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
    pref.halfWidthPx = Math.max(Math.abs(minX), Math.abs(maxX)) * pref.scale;
    pref.halfHeightPx = Math.max(Math.abs(minY), Math.abs(maxY)) * pref.scale;
  });

  /**
   * poly-decomp不要で安定動作する複合凸多角形ボディを生成
   * 描画シルエットのローカル原点(0,0)とのズレ(prefOffset)も厳密に記録する
   */
  let nextPrefBodyUid = 1;
  function createPrefectureBody(prefIndex, spawnX, spawnY, extraProps) {
    const pref = PREFECTURES[prefIndex];
    const scale = pref.scale;
    const subParts = [];

    for (let i = 0; i < pref.hullParts.length; i++) {
      const rawPts = pref.hullParts[i].map(([nx, ny]) => ({
        x: nx * scale,
        y: ny * scale
      }));
      Matter.Vertices.clockwiseSort(rawPts);
      const convex = Matter.Vertices.hull(rawPts);
      const centre = Matter.Vertices.centre(convex);
      const part = Matter.Body.create({
        position: { x: centre.x, y: centre.y },
        vertices: convex,
        friction: 0.34,
        frictionStatic: 0.48,
        restitution: 0.14,
        density: 0.0018
      });
      subParts.push(part);
    }

    const compound = Matter.Body.create({
      parts: subParts,
      friction: 0.34,
      frictionStatic: 0.48,
      frictionAir: 0.012,
      restitution: 0.14,
      slop: 0.04,
      label: 'pref_' + prefIndex
    });

    // 複合ボディの重心位置（ローカルシルエット座標系での位置）から描画オフセットを算出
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
    compound.blinkPhase = Math.random() * Math.PI * 2;
    compound.happyUntil = (extraProps && extraProps.happyUntil) || 0;
    compound.isAttackDrop = !!(extraProps && extraProps.isAttackDrop);
    compound.scaleAnim = (extraProps && extraProps.scaleAnim) || 1;

    return compound;
  }

  /**
   * 滑らかな角丸ポリゴンパスを描く（地図の海岸線らしさ＋ポップな丸み）
   */
  function traceSmoothPolygon(ctx, points, scale, smoothness) {
    const len = points.length;
    if (len < 3) return;
    const sm = smoothness === undefined ? 0.18 : smoothness;

    ctx.beginPath();
    for (let i = 0; i < len; i++) {
      const pPrev = points[(i - 1 + len) % len];
      const pCurr = points[i];
      const pNext = points[(i + 1) % len];

      const x0 = pPrev[0] * scale;
      const y0 = pPrev[1] * scale;
      const x1 = pCurr[0] * scale;
      const y1 = pCurr[1] * scale;
      const x2 = pNext[0] * scale;
      const y2 = pNext[1] * scale;

      const ax = x1 + (x0 - x1) * sm;
      const ay = y1 + (y0 - y1) * sm;
      const bx = x1 + (x2 - x1) * sm;
      const by = y1 + (y2 - y1) * sm;

      if (i === 0) {
        ctx.moveTo(ax, ay);
      } else {
        ctx.lineTo(ax, ay);
      }
      ctx.quadraticCurveTo(x1, y1, bx, by);
    }
    ctx.closePath();
  }

  /**
   * 都道府県のシルエット・琵琶湖・白縁取り・かわいい表情・県名を描画
   * 呼び出し元で位置・回転・スケールがセットされた状態、または(cx, cy, scale)指定で使用可能
   */
  function drawPrefectureShape(ctx, prefIndex, opts) {
    const pref = PREFECTURES[prefIndex];
    const scale = (opts && opts.scale) || pref.scale;
    const showFace = opts && opts.showFace !== undefined ? opts.showFace : true;
    const showLabel = opts && opts.showLabel !== undefined ? opts.showLabel : true;
    const mood = (opts && opts.mood) || 'normal'; // 'normal' | 'happy' | 'blink' | 'danger' | 'attack'
    const outlineWidth = (opts && opts.outlineWidth) || Math.max(2.0, scale * 0.085);

    // 1. 地図シルエット本体（グラデーション塗り）
    traceSmoothPolygon(ctx, pref.drawPath, scale, 0.16);
    const grad = ctx.createLinearGradient(0, -scale, 0, scale);
    grad.addColorStop(0, pref.fillTop);
    grad.addColorStop(1, pref.fillBottom);
    ctx.fillStyle = grad;
    ctx.fill();

    // 2. ほのかな上側ハイライト（立体感）
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, -scale * 0.55, scale * 0.95, scale * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. 滋賀県の中央に琵琶湖の模様を描画
    if (pref.hasBiwa && pref.biwaPath) {
      traceSmoothPolygon(ctx, pref.biwaPath, scale, 0.24);
      const biwaGrad = ctx.createLinearGradient(0, -scale * 0.55, 0, scale * 0.55);
      biwaGrad.addColorStop(0, '#72d4ff');
      biwaGrad.addColorStop(1, '#2b9be8');
      ctx.fillStyle = biwaGrad;
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, scale * 0.045);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();

      // 水面のきらめき
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = Math.max(1.0, scale * 0.032);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-scale * 0.12, -scale * 0.22);
      ctx.lineTo(scale * 0.06, -scale * 0.26);
      ctx.moveTo(-scale * 0.06, -0.06 * scale);
      ctx.lineTo(scale * 0.10, -0.08 * scale);
      ctx.stroke();
    }
    ctx.restore();

    // 4. 外側の白い縁取り＋ほんのり濃い輪郭線
    traceSmoothPolygon(ctx, pref.drawPath, scale, 0.16);
    ctx.lineJoin = 'round';
    ctx.lineWidth = outlineWidth + 1.4;
    ctx.strokeStyle = mood === 'attack' ? '#ff3b30' : pref.strokeDark;
    ctx.stroke();

    ctx.lineWidth = outlineWidth;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // 5. かわいい表情
    if (showFace && scale >= 12) {
      const fx = pref.faceOffset[0] * scale;
      const fy = pref.faceOffset[1] * scale;
      const fs = scale * pref.faceScale;
      const eyeGap = fs * 0.28;
      const eyeR = Math.max(1.5, fs * 0.085);

      ctx.save();
      ctx.translate(fx, fy);

      // ほっぺ（ピンクチーク）
      ctx.fillStyle = 'rgba(255, 118, 146, 0.52)';
      ctx.beginPath();
      ctx.ellipse(-eyeGap * 1.38, fs * 0.09, eyeR * 1.35, eyeR * 0.8, 0, 0, Math.PI * 2);
      ctx.ellipse(eyeGap * 1.38, fs * 0.09, eyeR * 1.35, eyeR * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // 目
      ctx.strokeStyle = '#3c281c';
      ctx.fillStyle = '#3c281c';
      ctx.lineWidth = Math.max(1.3, fs * 0.055);
      ctx.lineCap = 'round';

      if (mood === 'happy') {
        // にっこりアーチ目 (^ ^)
        [-1, 1].forEach((dir) => {
          ctx.beginPath();
          ctx.arc(dir * eyeGap, 0, eyeR * 1.15, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
        });
      } else if (mood === 'blink') {
        // まばたき (- -)
        [-1, 1].forEach((dir) => {
          ctx.beginPath();
          ctx.moveTo(dir * eyeGap - eyeR, 0);
          ctx.lineTo(dir * eyeGap + eyeR, 0);
          ctx.stroke();
        });
      } else if (mood === 'danger' || mood === 'attack') {
        // びっくり目 (> <)
        ctx.beginPath();
        ctx.arc(-eyeGap, 0, eyeR * 1.15, 0, Math.PI * 2);
        ctx.arc(eyeGap, 0, eyeR * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-eyeGap - eyeR * 0.3, -eyeR * 0.3, eyeR * 0.42, 0, Math.PI * 2);
        ctx.arc(eyeGap - eyeR * 0.3, -eyeR * 0.3, eyeR * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // くりくり瞳
        [-1, 1].forEach((dir) => {
          ctx.beginPath();
          ctx.arc(dir * eyeGap, 0, eyeR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(dir * eyeGap - eyeR * 0.32, -eyeR * 0.32, eyeR * 0.38, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#3c281c';
        });
      }

      // 口
      ctx.beginPath();
      if (mood === 'danger' || mood === 'attack') {
        ctx.arc(0, fs * 0.13, eyeR * 0.85, 0, Math.PI * 2);
        ctx.stroke();
      } else if (mood === 'happy') {
        ctx.arc(0, fs * 0.05, eyeR * 1.35, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.fillStyle = '#e56173';
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.arc(0, fs * 0.06, eyeR * 1.05, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();
      }

      ctx.restore();
    }

    // 6. 見やすい県名（白フチ＋こげ茶文字）
    if (showLabel && scale >= 14) {
      const lx = pref.labelOffset[0] * scale;
      const ly = pref.labelOffset[1] * scale;
      const fontSize = Math.max(9, Math.min(20, Math.round(scale * pref.labelScale)));

      ctx.save();
      ctx.translate(lx, ly);
      ctx.font = '900 ' + fontSize + 'px "Hiragino Maru Gothic ProN", "Yu Gothic UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.6, fontSize * 0.28);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeText(pref.shortName, 0, 0);
      ctx.fillStyle = '#3e291c';
      ctx.fillText(pref.shortName, 0, 0);
      ctx.restore();
    }
  }

  /**
   * 指定の矩形領域内に収まるように都道府県アイコンをセンタリング描画（NEXT・シンカの輪・タイトル用）
   */
  function drawPrefectureThumbnail(ctx, prefIndex, cx, cy, boxSize, opts) {
    const pref = PREFECTURES[prefIndex];
    const maxDim = Math.max(pref.normBounds.width, pref.normBounds.height);
    const scale = (boxSize * 0.82) / maxDim;

    ctx.save();
    ctx.translate(cx - pref.normBounds.cx * scale, cy - pref.normBounds.cy * scale);
    drawPrefectureShape(ctx, prefIndex, {
      scale,
      showFace: opts && opts.showFace !== undefined ? opts.showFace : true,
      showLabel: opts && opts.showLabel !== undefined ? opts.showLabel : false,
      mood: (opts && opts.mood) || 'normal',
      outlineWidth: Math.max(1.4, scale * 0.09)
    });
    ctx.restore();
  }

  global.PrefectureData = {
    PREFECTURES,
    DROP_MAX_INDEX,
    HOKKAIDO_VANISH_SCORE,
    createPrefectureBody,
    drawPrefectureShape,
    drawPrefectureThumbnail
  };
})(window);
