import * as cc from "cc";
import { serializable } from "../../scene/tree";
export function makeScene(name: string, mode: string) {
  const scene = new cc.Scene(name);
  const camNode = new cc.Node("Camera");
  scene.addChild(camNode);
  const camera = camNode.addComponent(cc.Camera);
  if (mode === "2d") {
    camera.projection = cc.Camera.ProjectionType.ORTHO;
    camera.orthoHeight = 360;
    camNode.setPosition(0, 0, 1e3);
    camera.near = 0.1;
    camera.far = 2e3;
    const canvas = new cc.Node("Canvas");
    scene.addChild(canvas);
    canvas.layer = cc.Layers.Enum.UI_2D;
    const transform = canvas.addComponent(cc.UITransform);
    transform.setContentSize(1280, 720);
    canvas.addComponent(cc.Canvas).cameraComponent = camera;
    camera.visibility = cc.Layers.Enum.UI_2D;
  } else {
    camNode.setPosition(0, 5, 10);
    camNode.lookAt(cc.Vec3.ZERO);
    const light = new cc.Node("Directional Light");
    scene.addChild(light);
    light.setRotationFromEuler(-45, -45, 0);
    light.addComponent(cc.DirectionalLight);
  }
  const asset = new cc.SceneAsset();
  asset.scene = scene;
  asset.name = name;
  try {
    return serializable(asset);
  } finally {
    scene.destroy();
  }
}
