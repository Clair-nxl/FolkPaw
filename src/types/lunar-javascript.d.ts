// lunar-javascript 没有自带类型声明，这里只声明用到的农历字段
declare module 'lunar-javascript' {
  export class Lunar {
    /** 农历月（闰月为负数） */
    getMonth(): number;
    /** 农历日 */
    getDay(): number;
  }
  export class Solar {
    static fromDate(date: Date): Solar;
    getLunar(): Lunar;
  }
}
