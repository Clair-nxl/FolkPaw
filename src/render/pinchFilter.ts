// 捏脸形变滤镜：用 GLSL 在片元着色器里做局部径向收缩，
// 把像素朝捏脸中心"吸"过去，松开后由外层弹簧把 strength 收回 0。
// 自研 shader，不依赖 Live2D / Spine。

import { Filter, GlProgram, UniformGroup } from 'pixi.js';

// 顶点着色器：与 PIXI v8 默认滤镜顶点一致，负责把容器区域映射到裁剪空间
const vertex = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition( void )
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord( void )
{
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void)
{
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
}
`;

// 片元着色器：以 uPinchCenter 为中心做高斯衰减的径向位移
const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec2 uPinchCenter;    // 捏脸中心（uv 坐标）
uniform float uPinchStrength; // 0 = 无形变；正数 = 向中心收缩
uniform vec2 uPinchRadius;    // 影响半径（uv 单位，x/y 分开以适配宽高比）

void main(void)
{
    vec2 uv = vTextureCoord;
    vec2 d = uv - uPinchCenter;
    // 椭圆高斯衰减：离中心越远影响越小
    vec2 q = d / uPinchRadius;
    float falloff = exp(-dot(q, q));
    // 把采样坐标往中心推，视觉上就是"被捏住"
    uv -= d * falloff * uPinchStrength;
    // 越界直接透明，避免边缘拖影
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        finalColor = vec4(0.0);
    } else {
        finalColor = texture(uTexture, uv);
    }
}
`;

/** 与 shader 里 uniform 对应的类型视图 */
interface PinchUniforms {
  uPinchCenter: Float32Array;
  uPinchStrength: number;
  uPinchRadius: Float32Array;
}

export class PinchFilter extends Filter {
  private readonly group: UniformGroup;

  constructor() {
    // UniformGroup 的 key 必须和 shader 里的 uniform 名字一致
    const group = new UniformGroup({
      uPinchCenter: { value: new Float32Array([0.5, 0.5]), type: 'vec2<f32>' },
      uPinchStrength: { value: 0, type: 'f32' },
      uPinchRadius: { value: new Float32Array([0.2, 0.2]), type: 'vec2<f32>' },
    });
    super({
      glProgram: GlProgram.from({ vertex, fragment, name: 'folkpaw-pinch-filter' }),
      resources: { pinchUniforms: group },
    });
    this.group = group;
  }

  /** 更新捏脸参数：中心与半径均为 uv 坐标（0..1） */
  setPinch(centerU: number, centerV: number, radiusU: number, radiusV: number, strength: number): void {
    const u = this.group.uniforms as unknown as PinchUniforms;
    u.uPinchCenter[0] = centerU;
    u.uPinchCenter[1] = centerV;
    u.uPinchRadius[0] = Math.max(1e-4, radiusU);
    u.uPinchRadius[1] = Math.max(1e-4, radiusV);
    u.uPinchStrength = strength;
  }
}
