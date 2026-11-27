import { section, test, ok, eq } from '../harness';
import {
  normalizeDeckOrderIds,
  applyDeckOrder,
  sortDecksDefault,
  collectDeckSubtreeIds,
  getSiblingDeckIds,
  resolveDropSiblingTarget,
  reorderSiblingDecks,
  moveSiblingDeckByStep,
  type DeckOrderNode,
} from '../../../frontend/src/utils/deckOrder';

const SAMPLE_TREE: DeckOrderNode[] = [
  { id: '1', parentId: null, depth: 0, name: 'Biology' },
  { id: '11', parentId: '1', depth: 1, name: 'Biology::Anatomy' },
  { id: '12', parentId: '1', depth: 1, name: 'Biology::Cell' },
  { id: '121', parentId: '12', depth: 2, name: 'Biology::Cell::Mitosis' },
  { id: '2', parentId: null, depth: 0, name: 'Chemistry' },
  { id: '3', parentId: null, depth: 0, name: 'Physics' },
  { id: '31', parentId: '3', depth: 1, name: 'Physics::Optics' },
];

section('deckOrder — Profile-scoped tree-aware deck sorting', () => {
  test('normalizeDeckOrderIds deduplicates, trims, and filters empty values', () => {
    eq(
      normalizeDeckOrderIds([' 2 ', '', null, '1', '2', undefined, 3]),
      ['2', '1', '3']
    );
    eq(normalizeDeckOrderIds('not-an-array'), []);
  });

  test('applyDeckOrder reorders top-level decks while carrying each subtree atomically', () => {
    const ordered = applyDeckOrder(SAMPLE_TREE, ['3', '1', '2']);
    eq(
      ordered.map((d) => d.id),
      ['3', '31', '1', '11', '12', '121', '2']
    );
  });

  test('applyDeckOrder reorders child siblings within same parent and appends new unordered decks', () => {
    const withExtra: DeckOrderNode[] = [
      ...SAMPLE_TREE,
      { id: '4', parentId: null, depth: 0, name: 'Zoology' },
    ];
    const ordered = applyDeckOrder(withExtra, ['12', '11', '3', '1', '2']);
    eq(
      ordered.map((d) => d.id),
      ['3', '31', '1', '12', '121', '11', '2', '4']
    );
  });

  test('collectDeckSubtreeIds gathers parent and all nested descendants cleanly', () => {
    eq(collectDeckSubtreeIds(SAMPLE_TREE, '1'), ['1', '11', '12', '121']);
    eq(collectDeckSubtreeIds(SAMPLE_TREE, '12'), ['12', '121']);
    eq(collectDeckSubtreeIds(SAMPLE_TREE, '2'), ['2']);
    eq(collectDeckSubtreeIds(SAMPLE_TREE, 'missing'), []);
  });

  test('resolveDropSiblingTarget prevents self-subtree drops and snaps descendant hovers to sibling parent', () => {
    eq(resolveDropSiblingTarget(SAMPLE_TREE, '1', '12', 'before'), null);
    eq(resolveDropSiblingTarget(SAMPLE_TREE, '2', '11', 'before'), {
      targetSiblingId: '1',
      position: 'after',
    });
    eq(resolveDropSiblingTarget(SAMPLE_TREE, '12', '31', 'after'), null);
    eq(resolveDropSiblingTarget(SAMPLE_TREE, '12', '1', 'after'), {
      targetSiblingId: '11',
      position: 'before',
    });
  });

  test('reorderSiblingDecks handles top-level and nested reordering plus no-op detection', () => {
    const noOp = reorderSiblingDecks(SAMPLE_TREE, [], '1', '2', 'before');
    eq(noOp, []);

    const topReordered = reorderSiblingDecks(SAMPLE_TREE, [], '3', '1', 'before');
    eq(
      applyDeckOrder(SAMPLE_TREE, topReordered).map((d) => d.id),
      ['3', '31', '1', '11', '12', '121', '2']
    );

    const childAlsoReordered = reorderSiblingDecks(
      applyDeckOrder(SAMPLE_TREE, topReordered),
      topReordered,
      '12',
      '11',
      'before'
    );
    eq(
      applyDeckOrder(SAMPLE_TREE, childAlsoReordered).map((d) => d.id),
      ['3', '31', '1', '12', '121', '11', '2']
    );
  });

  test('reorderSiblingDecks handles minimal parent-with-child + sibling tree [A, A1, B]', () => {
    const minimalTree: DeckOrderNode[] = [
      { id: 'A', parentId: null, depth: 0, name: 'Alpha' },
      { id: 'A1', parentId: 'A', depth: 1, name: 'Alpha::Sub' },
      { id: 'B', parentId: null, depth: 0, name: 'Beta' },
    ];
    const reordered = reorderSiblingDecks(minimalTree, [], 'B', 'A', 'before');
    eq(applyDeckOrder(minimalTree, reordered).map((d) => d.id), ['B', 'A', 'A1']);

    const steppedUp = moveSiblingDeckByStep(minimalTree, [], 'B', -1);
    ok(steppedUp !== null, 'Beta should move up before Alpha even when Alpha has a child');
    eq(applyDeckOrder(minimalTree, steppedUp!).map((d) => d.id), ['B', 'A', 'A1']);
  });

  test('moveSiblingDeckByStep supports keyboard ArrowUp/ArrowDown and boundary stops', () => {
    eq(moveSiblingDeckByStep(SAMPLE_TREE, [], '1', -1), null);
    eq(moveSiblingDeckByStep(SAMPLE_TREE, [], '3', 1), null);

    const movedUp = moveSiblingDeckByStep(SAMPLE_TREE, [], '2', -1);
    ok(movedUp !== null, 'Deck 2 should move up before Deck 1');
    eq(
      getSiblingDeckIds(applyDeckOrder(SAMPLE_TREE, movedUp!), '2'),
      ['2', '1', '3']
    );
  });

  test('sortDecksDefault restores alphabetical sibling order across all tree levels', () => {
    const scrambled = applyDeckOrder(SAMPLE_TREE, ['3', '2', '1', '12', '11']);
    eq(
      sortDecksDefault(scrambled).map((d) => d.id),
      SAMPLE_TREE.map((d) => d.id)
    );
  });
});
