import * as cc from "cc";
import { record } from "../../shared/errors";
import type { PrefabPreview } from "../../types/editor-native";
import type { PreviewArgs } from "./requests";
export const fit2D = async function (
  preview: PrefabPreview,
  a: PreviewArgs & {
    uuid: string;
  },
) {
  const width = a.width || 1024,
    height = a.height || 1024;
  // Warm-up updates asynchronous font atlases, Label sizing and Widget/Layout.
  await preview.queryPreviewData({ width, height });
  await preview.queryPreviewData({ width, height });
  const transforms =
    preview._modelNode?.getComponentsInChildren<cc.UITransform>(cc.UITransform) || [];
  let bounds: cc.Rect | undefined;
  for (const transform of transforms) {
    if (!transform.node.activeInHierarchy) {
      continue;
    }
    const rect = transform.getBoundingBoxToWorld();
    if (!(rect.width > 0 && rect.height > 0)) {
      continue;
    }
    bounds = bounds
      ? cc.Rect.union(new cc.Rect(), bounds, rect)
      : new cc.Rect(rect.x, rect.y, rect.width, rect.height);
  }
  const camera = preview.cameraComp;
  if (bounds && camera) {
    if (!a.camera?.orthoHeight) {
      camera.orthoHeight =
        Math.max(bounds.height / 2, bounds.width / ((2 * width) / height), 1) * 1.12;
    }
    if (!a.camera?.position) {
      const old = camera.node.worldPosition;
      camera.node.setWorldPosition(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
        old.z,
      );
    }
  }
  camera?.camera?.update(true);
  return {
    bounds: bounds
      ? { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }
      : null,
    orthoHeight: camera?.orthoHeight,
    aspect: width / height,
  };
};
export async function capture(
  a: PreviewArgs & {
    uuid: string;
  },
) {
  const source = cce.Preview?.prefabPreview;
  if (!source?.constructor) {
    throw new Error("UNSUPPORTED_CAPABILITY: prefab preview");
  }
  const preview = new source.constructor();
  let renderTexture: cc.RenderTexture | undefined;
  const name = `cocos-mcp-${Date.now()}`;
  try {
    preview.init(name, name);
    await preview.setPrefab(a.uuid);
    const isUI = !!preview._modelNode?.getComponentsInChildren<cc.UITransform>(cc.UITransform)
      ?.length;
    const is2d = a.mode === "2d" || (a.mode !== "3d" && isUI);
    if (preview.is2DView() !== is2d) {
      preview.viewToggle();
    }
    preview.resetCameraView();
    preview.enableGrid = false;
    preview.enableAxis = false;
    if (preview.grid?.node) {
      preview.grid.node.active = false;
    }
    if (preview.worldAxisNode) {
      preview.worldAxisNode.active = false;
    }
    const cam = preview.cameraComp;
    if (preview.scene?.globals?.skybox) {
      preview.scene.globals.skybox.enabled = false;
    }
    const bg = a.background || [32, 34, 39, 255];
    for (const camera of preview.scene?.getComponentsInChildren<cc.Camera>(cc.Camera) || []) {
      if (camera.node.name === "axis-camera") {
        camera.enabled = false;
        continue;
      }
      camera.clearFlags = cc.Camera.ClearFlag.SOLID_COLOR;
      camera.clearColor = new cc.Color(bg[0], bg[1], bg[2], a.transparent ? 0 : (bg[3] ?? 255));
    }
    if (cam) {
      cam.clearFlags = cc.Camera.ClearFlag.SOLID_COLOR;
      cam.clearColor = new cc.Color(bg[0], bg[1], bg[2], a.transparent ? 0 : (bg[3] ?? 255));
      if (a.camera?.position) {
        cam.node.setPosition(
          new cc.Vec3(a.camera.position.x, a.camera.position.y, a.camera.position.z),
        );
      }
      if (a.camera?.rotation) {
        cam.node.setRotationFromEuler(
          a.camera.rotation.x,
          a.camera.rotation.y,
          a.camera.rotation.z,
        );
      }
      if (a.camera?.orthoHeight) {
        cam.orthoHeight = a.camera.orthoHeight;
      }
      if (a.camera?.fov) {
        cam.fov = a.camera.fov;
      }
    }
    for (const renderer of preview.scene?.getComponentsInChildren<cc.MeshRenderer>(
      cc.MeshRenderer,
    ) || []) {
      let n: cc.Node | null = renderer.node;
      let belongs = false;
      while (n) {
        if (n === preview._modelNode) {
          belongs = true;
          break;
        }
        n = n.parent;
      }
      if (!belongs) {
        renderer.enabled = false;
      }
    }
    const width = a.width || 1024,
      height = a.height || 1024;
    const buffer = preview.previewBuffer;
    if (!buffer?.getImageData) {
      throw new Error("UNSUPPORTED_CAPABILITY: preview pixel readback");
    }
    let result: unknown;
    if (is2d) {
      const framing = await fit2D(preview, a);
      result = await preview.queryPreviewData({ width, height });
      a._framing = framing;
    } else {
      const pipeline = cc.director.root?.pipeline;
      if (!pipeline?.render || !cam?.camera) {
        throw new Error("UNSUPPORTED_CAPABILITY: offscreen 3D pipeline");
      }
      renderTexture = new cc.RenderTexture();
      renderTexture.reset({ width, height });
      cam.targetTexture = renderTexture;
      cam.camera.attachToScene(preview.scene.renderScene!);
      const cameraList = cc.director.root!.cameraList,
        previous = cameraList.slice();
      try {
        cameraList.splice(0, cameraList.length, cam.camera);
        for (let i = 0; i < 2; i++) {
          cam.camera.update(true);
          preview.scene.renderScene!.update(cc.director.getTotalFrames());
          pipeline.render([cam.camera]);
        }
      } finally {
        cameraList.splice(0, cameraList.length, ...previous);
      }
      result = renderTexture.readPixels();
    }
    const data = result && typeof result === "object" ? record(result) : {};
    const raw = data.data || data.buffer || result || buffer.data;
    const pixels =
      raw instanceof ArrayBuffer
        ? new Uint8Array(raw)
        : ArrayBuffer.isView(raw)
          ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
          : new Uint8Array(raw as ArrayLike<number>);
    if (pixels.length !== width * height * 4) {
      throw new Error(`PREVIEW_FAILED: invalid RGBA buffer (${pixels.length})`);
    }
    const api = buffer.device?.gfxAPI;
    const flipY = buffer.needInvertGFXApi?.includes(api ?? -1) ?? true;
    return {
      width,
      height,
      rgba: Buffer.from(pixels).toString("base64"),
      flipY,
      api,
      mode: is2d ? "2d" : "3d",
      diagnostics: {
        framing: a._framing || null,
        keys: Object.keys(preview),
        is2d,
        rendered: (
          cc.director.root?.pipeline?.pipelineSceneData as unknown as
            | {
                renderObjects?: unknown[];
              }
            | undefined
        )?.renderObjects?.length,
        cameraSize: [cam?.camera?.width, cam?.camera?.height],
        meshDebug: preview._modelNode
          ?.getComponentsInChildren<cc.MeshRenderer>(cc.MeshRenderer)
          .map((c) => ({
            enabled: c.model?.enabled,
            vis: c.model?.visFlags,
            inFrustum: c.model?.worldBounds
              ? cc.geometry.intersect.aabbFrustum(c.model.worldBounds, cam.camera.frustum)
              : null,
            subModels: c.model?.subModels?.length,
          })),
        cameras: preview.scene?.getComponentsInChildren<cc.Camera>(cc.Camera).map((c) => ({
          name: c.node.name,
          position: c.node.position,
          worldPosition: c.node.worldPosition,
          rotation: c.node.eulerAngles,
          projection: c.projection,
          visibility: c.visibility,
          rect: c.rect,
          enabled: c.enabled,
          near: c.near,
          far: c.far,
          sceneMatches: c.camera?.scene === preview.scene.renderScene,
          models: c.camera?.scene?.models?.length,
        })),
        models: preview.scene
          ?.getComponentsInChildren<cc.MeshRenderer>(cc.MeshRenderer)
          .map((c) => ({
            name: c.node.name,
            position: c.node.worldPosition,
            active: c.node.activeInHierarchy,
            enabled: c.enabled,
            layer: c.node.layer,
            mesh: c.mesh?._uuid,
            model: !!c.model,
            scene: c.model?.scene === preview.scene?.renderScene,
            bounds: c.model?.worldBounds,
            materials: c.sharedMaterials?.map((m) => m?.name),
          })),
      },
    };
  } finally {
    if (renderTexture) {
      if (preview.cameraComp) {
        preview.cameraComp.targetTexture = null;
      }
      renderTexture.destroy();
    }
    preview.hide?.();
    preview.clearPreviewBuffer?.();
    preview.previewBuffer?.clear?.();
    preview.scene?.destroy?.();
  }
}
