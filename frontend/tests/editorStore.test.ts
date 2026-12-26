import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '../src/stores/editorStore';

describe('editorStore layer & undo/redo state', () => {
  beforeEach(() => {
    useEditorStore.setState({
      layers: [],
      textEdits: [],
      imageEdits: [],
      redactions: [],
      selectedIds: [],
      clipboard: [],
      past: [],
      future: [],
      currentPage: 0,
    });
  });

  it('adds layers with increasing zIndex and supports undo/redo', () => {
    const store = useEditorStore.getState();
    store.addLayer({
      id: 'l1',
      name: 'First',
      type: 'text',
      pageIndex: 0,
      x: 10,
      y: 20,
      width: 100,
      height: 30,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: 'Hello',
    });
    store.addLayer({
      id: 'l2',
      name: 'Second',
      type: 'shape',
      pageIndex: 0,
      x: 40,
      y: 50,
      width: 80,
      height: 80,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      shapeKind: 'rect',
    });

    expect(useEditorStore.getState().layers).toHaveLength(2);
    expect(useEditorStore.getState().layers[1].zIndex).toBeGreaterThan(
      useEditorStore.getState().layers[0].zIndex
    );

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().layers).toHaveLength(1);
    expect(useEditorStore.getState().layers[0].id).toBe('l1');

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().layers).toHaveLength(2);
  });

  it('supports reordering, grouping, copy/paste, and deletion', () => {
    const store = useEditorStore.getState();
    store.addLayer({
      id: 'a',
      name: 'Layer A',
      type: 'shape',
      pageIndex: 0,
      x: 10,
      y: 10,
      width: 50,
      height: 50,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
    });
    store.addLayer({
      id: 'b',
      name: 'Layer B',
      type: 'shape',
      pageIndex: 0,
      x: 20,
      y: 20,
      width: 50,
      height: 50,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
    });

    store.reorderLayer('a', 'front');
    const sorted = [...useEditorStore.getState().layers].sort((x, y) => x.zIndex - y.zIndex);
    expect(sorted[1].id).toBe('a');

    store.selectMultiple(['a', 'b']);
    store.groupSelected();
    const gid = useEditorStore.getState().layers[0].groupId;
    expect(gid).toBeTruthy();
    expect(useEditorStore.getState().layers[1].groupId).toBe(gid);

    store.copySelected();
    store.pasteClipboard();
    expect(useEditorStore.getState().layers).toHaveLength(4);
  });
});
