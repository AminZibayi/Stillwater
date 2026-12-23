import { CHART_H, CHART_W, buildSanctuaryChartData } from '@/content/sanctuaryChart';
import { formatNumber, getBiomeName, m } from '@/platform/i18n';
import type { StillwaterSaveV1 } from '@/platform/persistence';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

/**
 * Builds the accurate fog-of-war dead-reckoning Sanctuary Chart as an inline SVG for a save.
 * Shared by the Journal drawer chart pane and the fold-in reveal preview; `idPrefix` keeps
 * filter/gradient ids unique when both instances coexist in the document.
 */
export function buildSanctuaryChartSvg(save: StillwaterSaveV1, idPrefix = 'chart'): SVGSVGElement {
  const chart = buildSanctuaryChartData(save);
  const washId = `${idPrefix}WatercolorWash`;
  const glowId = `${idPrefix}LanternGlow`;

  const svg = svgEl('svg', {
    class: 'chart-svg',
    viewBox: `0 0 ${CHART_W} ${CHART_H}`,
    'aria-hidden': 'true',
  });

  const defs = svgEl('defs', {});
  const washFilter = svgEl('filter', {
    id: washId,
    x: '-20%',
    y: '-20%',
    width: '140%',
    height: '140%',
  });
  washFilter.appendChild(svgEl('feGaussianBlur', { stdDeviation: '8' }));

  const glowFilter = svgEl('filter', {
    id: glowId,
    x: '-70%',
    y: '-70%',
    width: '240%',
    height: '240%',
  });
  glowFilter.appendChild(svgEl('feGaussianBlur', { stdDeviation: '3.2', result: 'blur' }));
  const merge = svgEl('feMerge', {});
  merge.append(svgEl('feMergeNode', { in: 'blur' }), svgEl('feMergeNode', { in: 'SourceGraphic' }));
  glowFilter.appendChild(merge);
  defs.append(washFilter, glowFilter);
  svg.appendChild(defs);

  // Layer 1: Soft feathered watercolor washes across discovered chunks only
  const washGroup = svgEl('g', { filter: `url(#${washId})` });
  for (const cell of chart.cells) {
    const [r, g, b] = cell.tintRgb;
    washGroup.appendChild(
      svgEl('rect', {
        x: (cell.x - 3).toFixed(1),
        y: (cell.y - 3).toFixed(1),
        width: (cell.width + 6).toFixed(1),
        height: (cell.height + 6).toFixed(1),
        rx: '8',
        fill: `rgb(${r}, ${g}, ${b})`,
        'fill-opacity': '0.24',
      }),
    );
  }
  svg.appendChild(washGroup);

  // Layer 2: Soft frontier edges & hand-inked curved biome borders
  const borderGroup = svgEl('g', {});
  for (const edge of chart.borders) {
    const d = `M ${edge.x1.toFixed(1)} ${edge.y1.toFixed(1)} Q ${edge.cx.toFixed(1)} ${edge.cy.toFixed(1)} ${edge.x2.toFixed(1)} ${edge.y2.toFixed(1)}`;
    borderGroup.appendChild(
      svgEl('path', {
        d,
        fill: 'none',
        stroke: edge.kind === 'biome_border' ? 'rgba(34, 29, 24, 0.56)' : 'rgba(45, 38, 30, 0.16)',
        'stroke-width': edge.kind === 'biome_border' ? '1.35' : '1',
        'stroke-dasharray': edge.kind === 'biome_border' ? '5 3.5' : '2 5',
        'stroke-linecap': 'round',
      }),
    );
  }
  svg.appendChild(borderGroup);

  // Layer 3: Origin Boathouse & discovered Outpost Piers
  const pierGroup = svgEl('g', {});
  for (const pier of chart.piers) {
    if (pier.kind === 'boathouse') {
      const px = pier.x.toFixed(1);
      pierGroup.appendChild(
        svgEl('path', {
          d: `M ${(pier.x - 6).toFixed(1)} ${(pier.y + 1).toFixed(1)} L ${px} ${(pier.y - 5).toFixed(1)} L ${(pier.x + 6).toFixed(1)} ${(pier.y + 1).toFixed(1)} L ${(pier.x + 4.5).toFixed(1)} ${(pier.y + 5).toFixed(1)} L ${(pier.x - 4.5).toFixed(1)} ${(pier.y + 5).toFixed(1)} Z`,
          fill: '#8b6345',
          stroke: '#10161b',
          'stroke-width': '1.1',
          'stroke-linejoin': 'round',
        }),
      );
      const label = svgEl('text', {
        x: px,
        y: (pier.y - 10).toFixed(1),
        class: 'chart-boathouse-text',
        'text-anchor': 'middle',
      });
      label.textContent = m.journal_chart_boathouse();
      pierGroup.appendChild(label);
    } else {
      const marker = svgEl('circle', {
        cx: pier.x.toFixed(1),
        cy: pier.y.toFixed(1),
        r: '2.6',
        fill: 'none',
        stroke: '#5c4738',
        'stroke-width': '1.2',
      });
      marker.appendChild(svgEl('title', {})).textContent = m.journal_chart_outpost_pier();
      pierGroup.appendChild(marker);
    }
  }
  svg.appendChild(pierGroup);

  // Layer 4: Exact lit stone sanctuaries
  const sanctuaryGroup = svgEl('g', {});
  for (const s of chart.sanctuaries) {
    const dot = svgEl('circle', {
      cx: s.x.toFixed(1),
      cy: s.y.toFixed(1),
      r: '4.4',
      fill: '#f2c27c',
      stroke: '#10161b',
      'stroke-width': '1.15',
      filter: `url(#${glowId})`,
    });
    dot.appendChild(svgEl('title', {})).textContent = m.journal_chart_sanctuary_tooltip({
      cx: formatNumber(s.cx),
      cz: formatNumber(s.cz),
    });
    sanctuaryGroup.appendChild(dot);
  }
  svg.appendChild(sanctuaryGroup);

  // Layer 5: Connected-component biome labels over their exact discovered territories
  const labelGroup = svgEl('g', {});
  for (const lbl of chart.labels) {
    const text = svgEl('text', {
      x: lbl.x.toFixed(1),
      y: lbl.y.toFixed(1),
      class: 'chart-biome-text',
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
    });
    text.textContent = getBiomeName(lbl.biomeId);
    labelGroup.appendChild(text);
  }
  svg.appendChild(labelGroup);

  return svg;
}
