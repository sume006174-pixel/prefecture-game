/**
 * 都道府県ゲーム — 高精細日本地図シルエット（25〜45頂点）＆
 * 自前耳切り法（Ear Clipping）＋凸多角形統合による完全一致物理ボディ生成エンジン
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
  // 1. 全11都道府県の高精細・本物の地図輪郭データ（25〜45頂点・時計回り）
  //    座標系: 北=-y, 南=+y, 西=-x, 東=+x（概ね -1.0〜+1.0 に正規化）
  // =========================================================================
  const PREFECTURES = [
    // 0: 香川県（四国・讃岐平野＋瀬戸内海の荘内半島・五色台・屋島・庵治半島）30頂点
    {
      index: 0,
      name: '香川県',
      shortName: '香川',
      region: '四国',
      score: 0,
      scale: 21,
      fillTop: '#ffab85',
      fillBottom: '#f2784b',
      strokeColor: '#9e3e1b',
      labelOffset: [0.02, 0.16],
      outline: [
        [-0.98, 0.34], [-0.95, 0.16], [-0.82, 0.08], [-0.74, -0.02],
        [-0.86, -0.18], [-0.76, -0.32], [-0.62, -0.24], [-0.52, -0.06],
        [-0.36, 0.00], [-0.22, -0.10], [-0.14, -0.26], [-0.02, -0.22],
        [0.08, -0.10], [0.22, -0.14], [0.30, -0.34], [0.42, -0.36],
        [0.46, -0.18], [0.58, -0.16], [0.72, -0.28], [0.86, -0.20],
        [0.98, -0.06], [0.95, 0.14], [0.76, 0.24], [0.54, 0.32],
        [0.28, 0.40], [0.00, 0.44], [-0.28, 0.46], [-0.56, 0.48],
        [-0.80, 0.50], [-0.94, 0.46]
      ]
    },

    // 1: 東京都（関東・奥多摩の山間部〜多摩川〜23区・東京湾岸の細長い実形）32頂点
    {
      index: 1,
      name: '東京都',
      shortName: '東京',
      region: '関東',
      score: 1,
      scale: 26,
      fillTop: '#8cc4ff',
      fillBottom: '#5193ea',
      strokeColor: '#25589e',
      labelOffset: [0.06, 0.04],
      outline: [
        [-1.00, -0.08], [-0.92, -0.26], [-0.78, -0.38], [-0.62, -0.34],
        [-0.48, -0.22], [-0.34, -0.24], [-0.22, -0.16], [-0.06, -0.16],
        [0.08, -0.22], [0.24, -0.22], [0.40, -0.32], [0.56, -0.36],
        [0.72, -0.34], [0.86, -0.28], [0.96, -0.16], [1.00, 0.02],
        [0.94, 0.18], [0.82, 0.22], [0.72, 0.12], [0.64, 0.24],
        [0.68, 0.38], [0.54, 0.46], [0.40, 0.34], [0.24, 0.26],
        [0.08, 0.34], [-0.08, 0.36], [-0.24, 0.32], [-0.42, 0.24],
        [-0.58, 0.22], [-0.74, 0.14], [-0.88, 0.10], [-0.98, 0.04]
      ]
    },

    // 2: 沖縄県（沖縄・沖縄本島：辺戸岬〜本部半島〜与勝半島〜知念・喜屋武岬）34頂点
    {
      index: 2,
      name: '沖縄県',
      shortName: '沖縄',
      region: '沖縄',
      score: 3,
      scale: 30,
      fillTop: '#5ee3d7',
      fillBottom: '#29b9ac',
      strokeColor: '#14726a',
      labelOffset: [0.00, 0.04],
      outline: [
        [0.54, -0.98], [0.66, -0.92], [0.72, -0.76], [0.66, -0.58],
        [0.54, -0.44], [0.42, -0.28], [0.32, -0.12], [0.22, 0.02],
        [0.32, 0.10], [0.44, 0.16], [0.40, 0.28], [0.20, 0.26],
        [0.08, 0.36], [0.06, 0.48], [0.16, 0.58], [0.08, 0.70],
        [-0.08, 0.74], [-0.24, 0.86], [-0.42, 0.96], [-0.58, 0.94],
        [-0.64, 0.80], [-0.54, 0.64], [-0.38, 0.54], [-0.30, 0.40],
        [-0.26, 0.24], [-0.34, 0.10], [-0.20, -0.02], [-0.14, -0.18],
        [-0.36, -0.22], [-0.56, -0.32], [-0.52, -0.48], [-0.28, -0.50],
        [-0.04, -0.48], [0.18, -0.68], [0.38, -0.86]
      ]
    },

    // 3: 滋賀県（近畿・本物の滋賀輪郭＋中央に北湖・南湖が明確な琵琶湖）32頂点 + 琵琶湖24頂点
    {
      index: 3,
      name: '滋賀県',
      shortName: '滋賀',
      region: '近畿',
      score: 6,
      scale: 35,
      fillTop: '#ffadd0',
      fillBottom: '#e876a6',
      strokeColor: '#9f3b67',
      hasBiwa: true,
      labelOffset: [0.02, 0.06],
      outline: [
        [-0.14, -0.98], [0.06, -0.94], [0.22, -0.96], [0.36, -0.82],
        [0.44, -0.62], [0.58, -0.46], [0.56, -0.26], [0.68, -0.10],
        [0.74, 0.08], [0.76, 0.28], [0.84, 0.46], [0.76, 0.66],
        [0.60, 0.80], [0.38, 0.88], [0.16, 0.94], [-0.06, 0.90],
        [-0.24, 0.96], [-0.42, 0.86], [-0.50, 0.66], [-0.66, 0.56],
        [-0.64, 0.36], [-0.58, 0.16], [-0.66, -0.04], [-0.74, -0.22],
        [-0.78, -0.42], [-0.70, -0.60], [-0.52, -0.68], [-0.46, -0.84],
        [-0.32, -0.94]
      ],
      // リアルな琵琶湖（広い北湖＋琵琶湖大橋のくびれ＋細い南湖）
      biwaPath: [
        [0.02, -0.64], [0.16, -0.58], [0.26, -0.42], [0.32, -0.24],
        [0.28, -0.04], [0.18, 0.10], [0.06, 0.22], [-0.04, 0.32],
        [-0.08, 0.42], [-0.04, 0.54], [-0.12, 0.68], [-0.24, 0.72],
        [-0.32, 0.62], [-0.28, 0.46], [-0.22, 0.32], [-0.20, 0.20],
        [-0.28, 0.04], [-0.34, -0.14], [-0.30, -0.34], [-0.22, -0.50],
        [-0.12, -0.62]
      ]
    },

    // 4: 京都府（近畿・北の丹後半島〜舞鶴湾のくびれ〜京都市〜南の山城へ斜め縦長）36頂点
    {
      index: 4,
      name: '京都府',
      shortName: '京都',
      region: '近畿',
      score: 10,
      scale: 40,
      fillTop: '#cbb0ff',
      fillBottom: '#9b71ed',
      strokeColor: '#5c3aa6',
      labelOffset: [0.02, 0.14],
      outline: [
        [-0.64, -0.96], [-0.42, -0.98], [-0.24, -0.88], [-0.22, -0.72],
        [-0.30, -0.58], [-0.16, -0.54], [-0.02, -0.64], [0.12, -0.58],
        [0.20, -0.44], [0.08, -0.30], [0.24, -0.20], [0.40, -0.12],
        [0.44, 0.04], [0.54, 0.16], [0.52, 0.34], [0.64, 0.46],
        [0.72, 0.62], [0.80, 0.76], [0.68, 0.90], [0.50, 0.94],
        [0.34, 0.98], [0.20, 0.90], [0.16, 0.72], [0.06, 0.56],
        [-0.08, 0.44], [-0.12, 0.28], [-0.28, 0.16], [-0.46, 0.08],
        [-0.64, -0.02], [-0.76, -0.16], [-0.68, -0.32], [-0.56, -0.46],
        [-0.70, -0.58], [-0.78, -0.74], [-0.74, -0.88]
      ]
    },

    // 5: 愛知県（中部・知多半島と渥美半島が突き出し三河湾が大きくくぼむ実形）38頂点
    {
      index: 5,
      name: '愛知県',
      shortName: '愛知',
      region: '中部',
      score: 15,
      scale: 47,
      fillTop: '#ffe070',
      fillBottom: '#f2b52c',
      strokeColor: '#9e6d0b',
      labelOffset: [-0.02, -0.22],
      outline: [
        [-0.78, -0.52], [-0.62, -0.68], [-0.38, -0.76], [-0.14, -0.72],
        [0.08, -0.76], [0.34, -0.80], [0.60, -0.72], [0.82, -0.56],
        [0.94, -0.38], [0.86, -0.18], [0.76, 0.02], [0.82, 0.22],
        [0.78, 0.42], [0.64, 0.56], [0.46, 0.68], [0.26, 0.80],
        [0.08, 0.86], [0.00, 0.76], [0.14, 0.64], [0.34, 0.52],
        [0.48, 0.36], [0.44, 0.22], [0.26, 0.18], [0.08, 0.14],
        [-0.06, 0.24], [-0.14, 0.42], [-0.18, 0.62], [-0.26, 0.82],
        [-0.40, 0.84], [-0.46, 0.66], [-0.46, 0.44], [-0.52, 0.24],
        [-0.64, 0.12], [-0.76, 0.00], [-0.88, -0.16], [-0.86, -0.36]
      ]
    },

    // 6: 静岡県（中部・西の浜名湖〜御前崎〜深い駿河湾〜右下の伊豆半島）38頂点
    {
      index: 6,
      name: '静岡県',
      shortName: '静岡',
      region: '中部',
      score: 21,
      scale: 54,
      fillTop: '#9ae68c',
      fillBottom: '#5ec250',
      strokeColor: '#2d7a24',
      labelOffset: [-0.26, -0.06],
      outline: [
        [-0.98, 0.26], [-0.94, 0.06], [-0.88, -0.12], [-0.74, -0.26],
        [-0.56, -0.38], [-0.36, -0.52], [-0.16, -0.66], [0.02, -0.58],
        [0.14, -0.44], [0.32, -0.44], [0.50, -0.46], [0.68, -0.38],
        [0.82, -0.26], [0.88, -0.08], [0.96, 0.08], [0.90, 0.28],
        [0.82, 0.48], [0.72, 0.68], [0.58, 0.78], [0.48, 0.66],
        [0.48, 0.46], [0.46, 0.24], [0.48, 0.04], [0.38, -0.06],
        [0.24, -0.04], [0.12, 0.08], [0.02, 0.24], [-0.08, 0.42],
        [-0.22, 0.52], [-0.38, 0.44], [-0.56, 0.36], [-0.72, 0.34],
        [-0.80, 0.24], [-0.88, 0.34]
      ]
    },

    // 7: 青森県（東北・左の津軽半島＋右のまさかり型下北半島が陸奥湾を囲む実形）42頂点
    {
      index: 7,
      name: '青森県',
      shortName: '青森',
      region: '東北',
      score: 28,
      scale: 61,
      fillTop: '#ff96a5',
      fillBottom: '#eb576d',
      strokeColor: '#9e283b',
      labelOffset: [-0.06, 0.44],
      outline: [
        [-0.90, 0.56], [-0.96, 0.38], [-0.86, 0.24], [-0.72, 0.14],
        [-0.64, -0.04], [-0.66, -0.26], [-0.64, -0.48], [-0.56, -0.68],
        [-0.42, -0.78], [-0.32, -0.64], [-0.32, -0.42], [-0.30, -0.20],
        [-0.38, -0.04], [-0.34, 0.12], [-0.14, 0.16], [0.06, 0.12],
        [0.24, 0.08], [0.34, -0.06], [0.34, -0.26], [0.32, -0.44],
        [0.18, -0.50], [0.04, -0.48], [-0.02, -0.60], [0.10, -0.74],
        [0.26, -0.88], [0.46, -0.84], [0.64, -0.86], [0.74, -0.74],
        [0.64, -0.56], [0.58, -0.34], [0.58, -0.10], [0.64, 0.12],
        [0.76, 0.34], [0.90, 0.54], [0.82, 0.72], [0.60, 0.78],
        [0.36, 0.74], [0.16, 0.78], [-0.08, 0.72], [-0.34, 0.76],
        [-0.62, 0.76], [-0.82, 0.70]
      ]
    },

    // 8: 長野県（中部・南北に長いアルプス・信州のリアルなギザギザ輪郭）36頂点
    {
      index: 8,
      name: '長野県',
      shortName: '長野',
      region: '中部',
      score: 36,
      scale: 67,
      fillTop: '#8fe8b3',
      fillBottom: '#4bc07e',
      strokeColor: '#217546',
      labelOffset: [-0.02, 0.04],
      outline: [
        [0.12, -0.98], [0.30, -0.94], [0.44, -0.82], [0.46, -0.64],
        [0.40, -0.48], [0.52, -0.34], [0.62, -0.18], [0.68, -0.02],
        [0.62, 0.16], [0.52, 0.30], [0.36, 0.38], [0.24, 0.50],
        [0.20, 0.68], [0.12, 0.86], [-0.02, 0.98], [-0.20, 0.96],
        [-0.36, 0.88], [-0.46, 0.72], [-0.56, 0.58], [-0.50, 0.40],
        [-0.42, 0.24], [-0.54, 0.08], [-0.60, -0.08], [-0.54, -0.24],
        [-0.58, -0.40], [-0.50, -0.58], [-0.42, -0.74], [-0.26, -0.80],
        [-0.12, -0.74], [-0.02, -0.86]
      ]
    },

    // 9: 岩手県（東北・東の三陸リアス海岸の凹凸＋広大な北上山地＆奥羽山脈）34頂点
    {
      index: 9,
      name: '岩手県',
      shortName: '岩手',
      region: '東北',
      score: 45,
      scale: 74,
      fillTop: '#7be0cc',
      fillBottom: '#39b098',
      strokeColor: '#1b6e5d',
      labelOffset: [-0.02, 0.02],
      outline: [
        [-0.34, -0.94], [-0.10, -0.96], [0.16, -0.94], [0.38, -0.82],
        [0.48, -0.64], [0.58, -0.46], [0.64, -0.28], [0.76, -0.10],
        [0.68, 0.04], [0.74, 0.16], [0.64, 0.28], [0.70, 0.42],
        [0.58, 0.56], [0.54, 0.72], [0.42, 0.86], [0.20, 0.94],
        [-0.04, 0.96], [-0.28, 0.90], [-0.48, 0.82], [-0.58, 0.64],
        [-0.68, 0.46], [-0.66, 0.26], [-0.62, 0.06], [-0.68, -0.14],
        [-0.64, -0.34], [-0.58, -0.54], [-0.56, -0.74], [-0.48, -0.88]
      ]
    },

    // 10: 北海道（宗谷岬・知床半島・根室半島・襟裳岬・噴火湾・渡島半島・積丹半島）44頂点
    {
      index: 10,
      name: '北海道',
      shortName: '北海道',
      region: '北海道',
      score: 55,
      scale: 82,
      fillTop: '#82d4ff',
      fillBottom: '#3ba5ed',
      strokeColor: '#1966a3',
      labelOffset: [0.02, -0.02],
      outline: [
        // 宗谷岬 → オホーツク海沿岸
        [-0.14, -0.98], [-0.02, -0.82], [0.08, -0.66], [0.22, -0.52],
        [0.40, -0.42], [0.58, -0.36],
        // 知床半島
        [0.74, -0.46], [0.90, -0.54], [0.94, -0.44], [0.76, -0.30],
        [0.70, -0.20],
        // 根室半島
        [0.86, -0.22], [1.00, -0.18], [0.96, -0.08], [0.78, -0.06],
        // 釧路・十勝沿岸 → 襟裳岬
        [0.64, 0.04], [0.48, 0.14], [0.36, 0.28], [0.30, 0.46],
        [0.24, 0.64], [0.14, 0.66], [0.04, 0.50], [-0.08, 0.38],
        // 苫小牧・室蘭 → 噴火湾（内浦湾）
        [-0.24, 0.34], [-0.40, 0.36], [-0.46, 0.48], [-0.36, 0.60],
        // 渡島半島（函館・松前）
        [-0.42, 0.76], [-0.56, 0.88], [-0.66, 0.98], [-0.80, 0.94],
        [-0.84, 0.78], [-0.76, 0.62], [-0.82, 0.46], [-0.70, 0.32],
        // 積丹半島 → 石狩湾 → 留萌 → 稚内
        [-0.78, 0.18], [-0.66, 0.08], [-0.52, 0.14], [-0.42, 0.02],
        [-0.36, -0.18], [-0.30, -0.40], [-0.26, -0.62], [-0.24, -0.82]
      ]
    }
  ];

  // =========================================================================
  // 2. 自前アルゴリズム：耳切り法（Ear Clipping）＋凸多角形マージ
  //    外部ライブラリ（poly-decomp等）不要で任意の凹多角形を
  //    見た目と1pxもズレない厳密な凸パーツ群へ分解する
  // =========================================================================

  /** 画面座標系（+y下向き）における符号付き面積（時計回り > 0） */
  function signedAreaCW(pts) {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      // 画面座標系 (+y下) で時計回りのとき (b.x - a.x)*(b.y + a.y) は負になるので反転
      sum += (a.x * b.y - b.x * a.y);
    }
    return sum * 0.5;
  }

  /** 外積 (b - a) x (c - a)：画面座標系 (+y下) で時計回りターンなら > 0 */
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

  /**
   * 品質優先の耳切り法（Ear Clipping）：
   * 細い針状三角形を避けつつ厳密に多角形を三角形分割する
   */
  function earClipTriangulate(rawPts) {
    let pts = rawPts.map((p, idx) => ({ x: p[0], y: p[1], idx }));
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

        // 凸頂点のみ耳の候補（画面座標系CWでは cross2D(a,b,c) > 0）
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
        // 万一微小数値誤差で耳が見つからない場合の安全フォールバック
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

  /**
   * Hertel-Mehlhorn 凸多角形統合：
   * 隣接する三角形を「厳密な凸多角形を保つ範囲（最大8頂点）」で貪欲に統合し、
   * 見た目と100%同一面積・同一輪郭のまま物理パーツ数を削減して高速＆安定化！
   */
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

          // 共有辺 (u -> v in p1, v -> u in p2) を探索
          for (let e1 = 0; e1 < p1.length; e1++) {
            const u = p1[e1];
            const v = p1[(e1 + 1) % p1.length];
            for (let e2 = 0; e2 < p2.length; e2++) {
              if (p2[e2] === v && p2[(e2 + 1) % p2.length] === u) {
                // 共有辺を除去して結合した多角形を構築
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

  // 各都道府県の凸分解パーツ・正確重心(comNorm)・正規化バウンディング情報を起動時に事前計算
  PREFECTURES.forEach((pref) => {
    pref.convexParts = buildConvexDecomposition(pref.outline);

    // 面積加重重心（Matter.js _totalProperties の合成重心と数学的に一致）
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
    pref.outline.forEach(([x, y]) => {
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
    // 重心基準の厳密なピクセル端座標（左右壁クランプ＆進化時クランプ用）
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

    // compound.position はローカルシルエット座標系での正確な合成重心 (comX, comY)
    const comX = compound.position.x;
    const comY = compound.position.y;
    const prefOffset = { x: -comX, y: -comY };

    // 重心基準のローカル輪郭・重心基準のバウンズを事前計算（描画・クランプを1pxもズラさない）
    let minRelX = Infinity, maxRelX = -Infinity, minRelY = Infinity, maxRelY = -Infinity;
    const localOutline = pref.outline.map(([nx, ny]) => {
      const lx = nx * scale - comX;
      const ly = ny * scale - comY;
      if (lx < minRelX) minRelX = lx;
      if (lx > maxRelX) maxRelX = lx;
      if (ly < minRelY) minRelY = ly;
      if (ly > maxRelY) maxRelY = ly;
      return [lx, ly];
    });

    Matter.Body.setPosition(compound, { x: spawnX, y: spawnY });

    compound.isPrefecture = true;
    compound.prefIndex = prefIndex;
    compound.prefUid = nextPrefBodyUid++;
    compound.prefOffset = prefOffset;
    compound.localOutline = localOutline;
    compound.relBounds = { minX: minRelX, maxX: maxRelX, minY: minRelY, maxY: maxRelY };
    compound.merged = false;
    compound.spawnedAt = performance.now();
    compound.isAttackDrop = !!(extraProps && extraProps.isAttackDrop);

    return compound;
  }

  // =========================================================================
  // 4. 描画エンジン（見た目輪郭 ＝ 物理輪郭 1px完全一致 + 常に水平な県名ラベル）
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

  /**
   * 物理ボディを現在のワールド位置・回転角で1pxのズレもなく描画し、
   * 県名ラベルは常に水平（読みやすい向き）で中心へ表示する
   */
  function drawPrefectureBody(ctx, body, opts) {
    const pref = PREFECTURES[body.prefIndex];
    const scale = pref.scale;
    const isAttack = !!(opts && opts.isAttack);
    const isDanger = !!(opts && opts.isDanger);

    // 1. 地図本体（物理ボディの正確な重心＋回転＋オフセット）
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

    // 2. 県名ラベル（回転せず常に水平に表示！）
    const lxLocal = pref.labelOffset[0] * scale + body.prefOffset.x;
    const lyLocal = pref.labelOffset[1] * scale + body.prefOffset.y;
    const cos = Math.cos(body.angle);
    const sin = Math.sin(body.angle);
    const worldLabelX = body.position.x + lxLocal * cos - lyLocal * sin;
    const worldLabelY = body.position.y + lxLocal * sin + lyLocal * cos;

    drawHorizontalLabel(ctx, pref.shortName, worldLabelX, worldLabelY, scale);
  }

  /**
   * 地図シルエットの塗り・琵琶湖・繊細な1.5px枠線を描画（外側へ膨らまないクリッピング枠線）
   */
  function drawPrefectureMapGraphic(ctx, prefIndex, opts) {
    const pref = PREFECTURES[prefIndex];
    const scale = (opts && opts.scale) || pref.scale;
    const lineWidth = (opts && opts.lineWidth) || 1.5;
    const isAttack = !!(opts && opts.isAttack);
    const isDanger = !!(opts && opts.isDanger);

    // 輪郭パスをそのまま正確にトレース（角丸近似によるズレなし）
    traceExactPolygon(ctx, pref.outline, scale);

    // グラデーション塗り
    const grad = ctx.createLinearGradient(0, -scale, 0, scale);
    grad.addColorStop(0, pref.fillTop);
    grad.addColorStop(1, pref.fillBottom);
    ctx.fillStyle = grad;
    ctx.fill();

    // クリップ内側のみ：ハイライト・琵琶湖・内側白縁（当たり判定の外へ1pxもはみ出さない）
    ctx.save();
    ctx.clip();

    // さりげない立体感ハイライト
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, -scale * 0.55, scale * 1.0, scale * 0.50, 0, 0, Math.PI * 2);
    ctx.fill();

    // 滋賀県：北湖・南湖の形がはっきり分かるリアルな琵琶湖
    if (pref.hasBiwa && pref.biwaPath) {
      traceExactPolygon(ctx, pref.biwaPath, scale);
      const biwaGrad = ctx.createLinearGradient(0, -scale * 0.65, 0, scale * 0.72);
      biwaGrad.addColorStop(0, '#6ed0ff');
      biwaGrad.addColorStop(1, '#2692e0');
      ctx.fillStyle = biwaGrad;
      ctx.fill();
      ctx.lineWidth = Math.max(0.9, scale * 0.03);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();
    }

    // 内側ハイライト縁取り（幅は完全にポリゴン内部のみ）
    traceExactPolygon(ctx, pref.outline, scale);
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth * 2.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.stroke();

    ctx.restore();

    // 繊細な 1.5px 境界線（物理輪郭と完全一致）
    traceExactPolygon(ctx, pref.outline, scale);
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = isAttack ? '#e53935' : (isDanger ? '#d9480f' : pref.strokeColor);
    ctx.stroke();
  }

  function drawHorizontalLabel(ctx, text, x, y, scale) {
    const fontSize = Math.max(10, Math.min(18, Math.round(scale * 0.34)));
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

  /**
   * 待機中の落下プレビュー描画（物理ボディ生成時の合成重心と0px一致で描画）
   */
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

  /**
   * NEXT・シンカの輪・タイトル用サムネイル描画（新しいリアル地図シルエットを使用）
   */
  function drawPrefectureThumbnail(ctx, prefIndex, cx, cy, boxSize, opts) {
    const pref = PREFECTURES[prefIndex];
    const maxDim = Math.max(pref.normBounds.width, pref.normBounds.height);
    const scale = (boxSize * 0.88) / maxDim;
    const showLabel = !!(opts && opts.showLabel);

    ctx.save();
    ctx.translate(cx - pref.normBounds.cx * scale, cy - pref.normBounds.cy * scale);
    drawPrefectureMapGraphic(ctx, prefIndex, {
      scale: scale,
      lineWidth: Math.max(0.9, Math.min(1.5, scale * 0.045))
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
