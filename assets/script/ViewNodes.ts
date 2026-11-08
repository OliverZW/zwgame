import { Button, Label, Node } from 'cc';

export function child(parent: Node, name: string): Node {
    const node: Node | null = parent.getChildByName(name);
    if (!node) { throw new Error(`Missing node ${parent.name}/${name}`); }
    return node;
}

export function label(parent: Node, name: string): Label {
    const component: Label | null = child(parent, name).getComponent(Label);
    if (!component) { throw new Error(`Missing Label on ${name}`); }
    return component;
}

export function button(parent: Node, name: string): Node {
    const node: Node = child(parent, name);
    if (!node.getComponent(Button)) { throw new Error(`Missing Button on ${name}`); }
    return node;
}

