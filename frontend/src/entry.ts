import * as echarts from 'echarts'
import { start } from './router'
import { installECharts } from './charts'
installECharts((el)=>echarts.init(el,undefined,{renderer:'svg'}) as any)
start(document.querySelector<HTMLElement>('#app')!)
