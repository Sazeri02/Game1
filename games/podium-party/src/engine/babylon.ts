// Single entry point for everything the game uses from the Babylon.js engine.
//
// All imports resolve to this repository's engine sources (packages/dev/*/src) through the
// Vite aliases in vite.config.ts - the game never pulls Babylon from npm. Importing deep
// module paths (instead of the giant core barrel) keeps dev-server startup and bundles lean;
// the side-effect imports at the bottom register the scene components we rely on.

export { Engine } from "core/Engines/engine";
export { Scene } from "core/scene";
export type { AbstractEngine } from "core/Engines/abstractEngine";
export { Constants } from "core/Engines/constants";

export { Vector2, Vector3, Vector4, Quaternion, Matrix } from "core/Maths/math.vector";
export { Color3, Color4 } from "core/Maths/math.color";
export { Scalar } from "core/Maths/math.scalar";
export { Viewport } from "core/Maths/math.viewport";

export { Node } from "core/node";
export { TransformNode } from "core/Meshes/transformNode";
export { AbstractMesh } from "core/Meshes/abstractMesh";
export { Mesh } from "core/Meshes/mesh";
export { InstancedMesh } from "core/Meshes/instancedMesh";
export { VertexData } from "core/Meshes/mesh.vertexData";
export { VertexBuffer } from "core/Buffers/buffer";
export { BoundingInfo } from "core/Culling/boundingInfo";
export { TrailMesh } from "core/Meshes/trailMesh";
export { CreateBox } from "core/Meshes/Builders/boxBuilder";
export { CreateSphere } from "core/Meshes/Builders/sphereBuilder";
export { CreateCylinder } from "core/Meshes/Builders/cylinderBuilder";
export { CreateGround } from "core/Meshes/Builders/groundBuilder";
export { CreatePlane } from "core/Meshes/Builders/planeBuilder";
export { CreateDisc } from "core/Meshes/Builders/discBuilder";
export { CreateTorus } from "core/Meshes/Builders/torusBuilder";

export { FreeCamera } from "core/Cameras/freeCamera";
export { TargetCamera } from "core/Cameras/targetCamera";
export { Camera } from "core/Cameras/camera";

export { DirectionalLight } from "core/Lights/directionalLight";
export { HemisphericLight } from "core/Lights/hemisphericLight";
export { ShadowGenerator } from "core/Lights/Shadows/shadowGenerator";

export { Material } from "core/Materials/material";
export { Skeleton } from "core/Bones/skeleton";
export { Bone } from "core/Bones/bone";
export { StandardMaterial } from "core/Materials/standardMaterial";
export { ShaderMaterial } from "core/Materials/shaderMaterial";
export { MaterialPluginBase } from "core/Materials/materialPluginBase";
export type { MaterialDefines } from "core/Materials/materialDefines";
export type { UniformBuffer } from "core/Materials/uniformBuffer";
export { Texture } from "core/Materials/Textures/texture";
export { DynamicTexture } from "core/Materials/Textures/dynamicTexture";
export { RawTexture } from "core/Materials/Textures/rawTexture";
export { RenderTargetTexture } from "core/Materials/Textures/renderTargetTexture";
export type { BaseTexture } from "core/Materials/Textures/baseTexture";
export { ImageProcessingConfiguration } from "core/Materials/imageProcessingConfiguration";

export { ParticleSystem } from "core/Particles/particleSystem";
export { DefaultRenderingPipeline } from "core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
export { PostProcess } from "core/PostProcesses/postProcess";

export type { SubMesh } from "core/Meshes/subMesh";
export type { Observer } from "core/Misc/observable";
export type { Nullable } from "core/types";

// ---- Side effects: scene components the game depends on ------------------------------------
import "core/Lights/Shadows/shadowGeneratorSceneComponent";
import "core/Rendering/outlineRenderer";
import "core/Particles/particleSystemComponent";
import "core/Rendering/depthRendererSceneComponent";
import "core/Meshes/thinInstanceMesh";
import "core/Rendering/geometryBufferRendererSceneComponent";
