'use client'
import { useEffect, useRef } from 'react'
import * as echarts from 'echarts'
import { start } from '../src/router'
import { installECharts } from '../src/charts'

export default function Home(){
  const root=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    installECharts((el)=>echarts.init(el,undefined,{renderer:'svg'}))
    return start(root.current!)
  },[])
  return <div ref={root} className="min-h-screen"/>
}
