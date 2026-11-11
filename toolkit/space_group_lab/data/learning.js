/* Source-backed teaching examples. Fractional coordinates use the explicitly named
 * spglib Hall setting; cell lengths in Å, angles in degrees. These are selected
 * AFLOW prototype CIF parameters, not a universal room-temperature measurement.
 * See REFERENCES.md and data/crystals/ for the original scientific data. */
(function (global) {
  'use strict';
  const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const colors = { C: '#b6c6dc', Cl: '#8dde93', Na: '#bca8ff', Cs: '#c6a1ff',
    S: '#f5cc64', Zn: '#95cafa', Ti: '#9cabd9', O: '#ff8e82', Si: '#e5bd88' };
  const site = (element, position, multiplicity, wyckoff) => ({ element, position, multiplicity, wyckoff, color: colors[element] });
  const prototype = (id, name, formula, number, hallNumber, label, cell, sites) => ({
    id, name, formula, number, hallNumber, label, cell, sites,
    source: 'https://aflow.org/p/' + label + '/',
    cif: 'data/crystals/' + label + '.cif',
    sourceKind: 'AFLOW prototype CIF', retrieved: '2026-11-11'
  });
  const relation = (parent, parentHall, child, childHall, type, origin = [0, 0, 0]) => ({
    parent, parentHall, child, childHall, type, index: 2, maximal: true,
    basis: I.map(row => row.slice()), origin,
    convention: 'x_parent = P x_child + p',
    verification: 'Affine inclusion, translation subgroup, point group and index checked against spglib 2.7.0; index 2 implies maximal.'
  });
  global.CrystalLearning = {
    version: '1.0.0',
    examples: [
      prototype('halite', '岩盐', 'NaCl', 225, 523, 'AB_cF8_225_a_b-001', [5.63931, 5.63931, 5.63931, 90, 90, 90], [site('Cl', [0, 0, 0], 4, '4a'), site('Na', [0.5, 0.5, 0.5], 4, '4b')]),
      prototype('diamond', '金刚石', 'C', 227, 526, 'A_cF8_227_a-001', [3.55, 3.55, 3.55, 90, 90, 90], [site('C', [0.125, 0.125, 0.125], 8, '8a')]),
      prototype('cscl', '氯化铯', 'CsCl', 221, 517, 'AB_cP2_221_a_b-002', [4.07925, 4.07925, 4.07925, 90, 90, 90], [site('Cl', [0, 0, 0], 1, '1a'), site('Cs', [0.5, 0.5, 0.5], 1, '1b')]),
      prototype('zincblende', '闪锌矿', 'ZnS', 216, 512, 'AB_cF8_216_a_c-001', [5.4093, 5.4093, 5.4093, 90, 90, 90], [site('S', [0, 0, 0], 4, '4a'), site('Zn', [0.25, 0.25, 0.25], 4, '4c')]),
      prototype('wurtzite', '纤锌矿', 'ZnS', 186, 480, 'AB_hP4_186_b_b-001', [3.8227, 3.8227, 6.2607, 90, 90, 120], [site('S', [1/3, 2/3, 0.3748], 2, '2b'), site('Zn', [1/3, 2/3, 0], 2, '2b')]),
      prototype('rutile', '金红石', 'TiO₂', 136, 419, 'A2B_tP6_136_f_a-001', [4.5922, 4.5922, 2.9574, 90, 90, 90], [site('Ti', [0, 0, 0], 2, '2a'), site('O', [0.30496, 0.30496, 0], 4, '4f')]),
      prototype('quartz', 'α 石英', 'SiO₂', 152, 441, 'A2B_hP9_152_c_a-001', [4.914, 4.914, 5.406, 90, 90, 120], [site('Si', [0.4699, 0, 1/3], 3, '3a'), site('O', [0.413, 0.2668, 0.214], 6, '6c')])
    ],
    // A checked selection of individual embeddings, NOT the complete tables of A1.
    // Origin shifts matter: a group number alone cannot specify an embedding.
    relations: [
      relation(14, 81, 4, 6, 't', [0, 0, 0.25]),
      relation(14, 81, 7, 21, 't', [0, 0.25, 0]),
      relation(14, 81, 2, 2, 't'),
      relation(4, 6, 1, 1, 't'),
      relation(7, 21, 1, 1, 't'),
      relation(2, 2, 1, 1, 't'),
      relation(19, 115, 4, 6, 't', [0, 0, 0.25]),
      relation(225, 523, 216, 512, 't'),
      relation(221, 517, 215, 511, 't'),
      relation(229, 529, 221, 517, 'k')
    ],
    relationCoverage: '10 verified index-2 embeddings; selected examples, not a complete A1 subgroup or Wyckoff-splitting database.',
    references: [
      { title: 'International Tables A · 空间群', url: 'https://it.iucr.org/Ac/' },
      { title: 'A §2.1.3.6 · 投影图约定', url: 'https://onlinelibrary.wiley.com/iucr/itc/Ac/ch2o1v0001/' },
      { title: 'International Tables A1 · 群与子群', url: 'https://it.iucr.org/A1b/' },
      { title: 'IUCr · Symmetry database', url: 'https://symmdb.iucr.org/' },
      { title: 'spglib · Hall 设置与操作', url: 'https://spglib.readthedocs.io/en/v2.7.0/api/autodoc/spglib.spg.html' },
      { title: 'AFLOW · 晶体原型', url: 'https://aflow.org/p/' }
    ]
  };
})(window);
