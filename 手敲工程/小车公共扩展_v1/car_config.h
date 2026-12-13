#ifndef LEARN_CAR_CONFIG_H
#define LEARN_CAR_CONFIG_H
/* 用户实物：TI LaunchPad，绿色TB6612扩展板，轮趣MG310霍尔编码器版。
 * “绿色、很多5V/GND”不能确定模块VCC、STBY连接和6P线序。
 * 用户已确认霍尔版；本工程不猜线色、减速比或PPR，也不套用GMR线数。
 * 完成课程中的电压/线序/资源核对后，手工修改下面的确认值并重新编译。
 */
#ifndef CAR_HARDWARE_CONFIRMED
#define CAR_HARDWARE_CONFIRMED 0  /* 确认逻辑电平、VM、电流能力、共地和线序后改1。 */
#endif
#ifndef ENCODER_DIRECTION_CONFIRMED
#define ENCODER_DIRECTION_CONFIRMED 0 /* 架空验证“车轮向前→计数为正”后改1。 */
#endif
#ifndef COUNTS_PER_WHEEL_REV_LEFT
#define COUNTS_PER_WHEEL_REV_LEFT 0.0f /* 手转输出轮10圈总计数/10，填实测值。 */
#endif
#ifndef COUNTS_PER_WHEEL_REV_RIGHT
#define COUNTS_PER_WHEEL_REV_RIGHT 0.0f
#endif
#ifndef WHEEL_DIAMETER_MM_LEFT
#define WHEEL_DIAMETER_MM_LEFT 0.0f /* 带载滚动10圈实测距离/(10*pi)，而非猜轮胎标称值。 */
#endif
#ifndef WHEEL_DIAMETER_MM_RIGHT
#define WHEEL_DIAMETER_MM_RIGHT 0.0f
#endif
#define ENCODER_SIGN_LEFT 1
#define ENCODER_SIGN_RIGHT 1 /* 需要时只把此处改-1，别同时交换AB又反符号。 */
#define MOTOR_SIGN_LEFT 1
#define MOTOR_SIGN_RIGHT 1 /* 镜像安装常需不同符号，以实际“车辆向前”为准。 */
#define TARGET_SPEED_MM_S 20.0f /* 起步地面线速度；高线数GMR尤其要计算总边沿率。 */
#define KP 30.0f /* 输出单位为千分比；输入单位为每10ms计数误差，先低增益架空试。 */
#define KI 5.0f  /* 每秒积分增益；实际积分乘0.01s。不是通用最优值。 */
#define STRAIGHT_GAIN 0.02f /* 距离差mm→每10ms目标计数修正；限幅见controller.c。 */
#define PWM_LIMIT 300 /* 首轮调试限制30%，不保证所有负载都能起转。 */
#define PWM_SLEW 10 /* 每10ms最多改变1%；不能瞬间正反切换。 */
#define MAX_TOTAL_EDGE_RATE 12000U /* 教学保守预算；须通过示波器/丢计数测试重新论证。 */
#define CONTROL_PERIOD_S 0.01f
#define COMMAND_TIMEOUT_TICKS 100U /* 运行中每1s内须收到g保持指令；不会上电自跑。 */
#define RUN_LIMIT_TICKS 6000U /* car17 定距最长60秒，与状态机超时和验收表共用。 */
#define NO_PROGRESS_TICKS 100U /* 至少连续1秒无前进反馈，再检查预期边沿量。 */
#define STALL_MIN_EXPECTED_COUNTS 2.0f /* 累计请求至少2个计数仍无反馈，避免低速量化误判。 */
#define DIAGNOSTIC_PERIOD_TICKS 50U /* 500ms 诊断调度周期，实际输出时序待测。 */
#endif
