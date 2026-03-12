"use client"
import { useEffect, useState } from "react"

type Piece = "r" | "b" | "R" | "B" | null
type Board = Piece[][]
type Move = { sr:number; sc:number; dr:number; dc:number; cr?:number; cc?:number }

export default function GameAI() {

  // ---------- สร้างกระดาน ----------
  function createBoard(): Board {
    const bd: Board = []
    for (let r=0;r<8;r++){
      const row: Piece[] = []
      for (let c=0;c<8;c++){
        if ((r+c)%2===1 && r<2) row.push("b")
        else if ((r+c)%2===1 && r>5) row.push("r")
        else row.push(null)
      }
      bd.push(row)
    }
    return bd
  }

  const [board,setBoard] = useState<Board>(createBoard())
  const [turn,setTurn] = useState<"r"|"b">("r")
  const [selected,setSelected] = useState<{r:number;c:number}|null>(null)
  const [moves,setMoves] = useState<Move[]>([])
  const [winner,setWinner] = useState<string|null>(null)
  const [time,setTime] = useState(0)

  // ---------- Timer ----------
  useEffect(()=>{
    if (winner) return
    const t = setInterval(()=>setTime(v=>v+1),1000)
    return ()=>clearInterval(t)
  },[winner])

  function resetGame(){
    setBoard(createBoard())
    setTurn("r")
    setSelected(null)
    setMoves([])
    setWinner(null)
    setTime(0)
  }

  // ---------- ทิศทาง ----------
  const moveDir: Record<Exclude<Piece,null>, number[][]> = {
    r:[[-1,-1],[-1,1]],
    b:[[1,-1],[1,1]],
    R:[[-1,-1],[-1,1],[1,-1],[1,1]],
    B:[[-1,-1],[-1,1],[1,-1],[1,1]],
  }

  // ---------- เดินปกติ ----------
  function getMoves(bd:Board,r:number,c:number,piece:Exclude<Piece,null>):Move[]{
    const res:Move[]=[]

    // แม่หมาก เดินยาว
    if (piece==="R" || piece==="B"){
      for (const [dr,dc] of moveDir[piece]){
        let nr=r+dr
        let nc=c+dc
        while(nr>=0 && nr<8 && nc>=0 && nc<8 && !bd[nr][nc]){
          res.push({sr:r,sc:c,dr:nr,dc:nc})
          nr+=dr
          nc+=dc
        }
      }
      return res
    }

    // หมากธรรมดา
    for (const [dr,dc] of moveDir[piece]){
      const nr=r+dr
      const nc=c+dc
      if(nr>=0 && nr<8 && nc>=0 && nc<8 && !bd[nr][nc]){
        res.push({sr:r,sc:c,dr:nr,dc:nc})
      }
    }

    return res
  }

  // ---------- กิน ----------
  function getCaptures(bd:Board,r:number,c:number,piece:Exclude<Piece,null>):Move[]{
    const res:Move[]=[]
    const dirs = moveDir[piece]

    // แม่หมาก
    if (piece==="R" || piece==="B"){
      for (const [dr,dc] of dirs){
        let nr=r+dr
        let nc=c+dc
        let enemy:null|{r:number;c:number}=null

        while(nr>=0 && nr<8 && nc>=0 && nc<8){

          if(!bd[nr][nc]){
            nr+=dr
            nc+=dc
            continue
          }

          if(bd[nr][nc]!.toLowerCase()===piece.toLowerCase()) break

          enemy={r:nr,c:nc}

          nr+=dr
          nc+=dc

          while(nr>=0 && nr<8 && nc>=0 && nc<8 && !bd[nr][nc]){
            res.push({sr:r,sc:c,dr:nr,dc:nc,cr:enemy.r,cc:enemy.c})
            nr+=dr
            nc+=dc
          }

          break
        }
      }
      return res
    }

    // หมากธรรมดา
    for (const [dr,dc] of dirs){
      const r1=r+dr
      const c1=c+dc
      const r2=r+dr*2
      const c2=c+dc*2

      if(
        r2>=0 && r2<8 && c2>=0 && c2<8 &&
        bd[r1] &&
        bd[r1][c1] &&
        bd[r1][c1]!.toLowerCase()!==piece.toLowerCase() &&
        !bd[r2][c2]
      ){
        res.push({sr:r,sc:c,dr:r2,dc:c2,cr:r1,cc:c1})
      }
    }

    return res
  }

  // ---------- กินทั้งหมด ----------
  function getAllCaptures(bd:Board,side:"r"|"b"):Move[]{
    const caps:Move[]=[]
    for(let r=0;r<8;r++){
      for(let c=0;c<8;c++){
        const p=bd[r][c]
        if(p && p.toLowerCase()===side){
          caps.push(...getCaptures(bd,r,c,p))
        }
      }
    }
    return caps
  }

  // ---------- เช็คแพ้ชนะ ----------
  function checkWinner(bd:Board){
    let rCount=0
    let bCount=0

    for(let r=0;r<8;r++){
      for(let c=0;c<8;c++){
        const p=bd[r][c]
        if(p){
          if(p.toLowerCase()==="r") rCount++
          if(p.toLowerCase()==="b") bCount++
        }
      }
    }

    if(rCount===0) setWinner("AI ชนะ")
    if(bCount===0) setWinner("ผู้เล่นชนะ")
  }

  // ---------- ผู้เล่นคลิก ----------
  function handleClick(r:number,c:number){

    if(winner) return
    if(turn!=="r") return

    const piece = board[r][c]
    const forced = getAllCaptures(board,"r")

    // เลือกตัวหมาก
    if(piece && piece.toLowerCase()==="r"){
      setSelected({r,c})

      let m:Move[]=[]
      if(forced.length>0) m=getCaptures(board,r,c,piece)
      else m=[...getCaptures(board,r,c,piece),...getMoves(board,r,c,piece)]

      setMoves(m)
      return
    }

    if(!selected) return

    const mv = moves.find(m=>m.dr===r && m.dc===c)
    if(!mv) return

    const newBoard:Board = board.map(row=>[...row])
    const p = newBoard[mv.sr][mv.sc]

    newBoard[mv.sr][mv.sc]=null
    newBoard[mv.dr][mv.dc]=p

    if(mv.cr!==undefined) newBoard[mv.cr][mv.cc!]=null

    if(p==="r" && mv.dr===0) newBoard[mv.dr][mv.dc]="R"

    setBoard(newBoard)

    const more = getCaptures(newBoard,mv.dr,mv.dc,newBoard[mv.dr][mv.dc]!)
    if(mv.cr!==undefined && more.length>0){
      setSelected({r:mv.dr,c:mv.dc})
      setMoves(more)
      return
    }

    setSelected(null)
    setMoves([])
    setTurn("b")

    checkWinner(newBoard)

    setTimeout(()=>aiMove(newBoard),400)
  }

  // ---------- AI ----------
  function aiMove(bd:Board){

    const forced = getAllCaptures(bd,"b")
    const allMoves:Move[]=[]

    for(let r=0;r<8;r++){
      for(let c=0;c<8;c++){
        const p=bd[r][c]
        if(p && p.toLowerCase()==="b"){
          if(forced.length>0){
            allMoves.push(...getCaptures(bd,r,c,p))
          }else{
            allMoves.push(...getCaptures(bd,r,c,p))
            allMoves.push(...getMoves(bd,r,c,p))
          }
        }
      }
    }

    if(allMoves.length===0){
      setWinner("ผู้เล่นชนะ")
      return
    }

    const mv = allMoves[Math.floor(Math.random()*allMoves.length)]
    const newBoard:Board = bd.map(row=>[...row])

    const p = newBoard[mv.sr][mv.sc]

    newBoard[mv.sr][mv.sc]=null
    newBoard[mv.dr][mv.dc]=p

    if(mv.cr!==undefined) newBoard[mv.cr][mv.cc!]=null

    if(p==="b" && mv.dr===7) newBoard[mv.dr][mv.dc]="B"

    setBoard(newBoard)
    setTurn("r")

    checkWinner(newBoard)
  }

  // ---------- UI ----------
  return (
    <div style={{textAlign:"center"}}>

      <h1>Thai Checkers VS AI</h1>
      <h3>เวลา {time} วินาที</h3>

      <button onClick={resetGame}>Reset</button>

      {winner && <h2>{winner}</h2>}

      <div
        style={{
          display:"grid",
          gridTemplateColumns:"repeat(8,60px)",
          width:"480px",
          margin:"20px auto"
        }}
      >

        {board.map((row,r)=>
          row.map((cell,c)=>{

            const dark=(r+c)%2===1
            const highlight=moves.some(m=>m.dr===r && m.dc===c)

            return (
              <div
                key={r+"-"+c}
                onClick={()=>handleClick(r,c)}
                style={{
                  width:"60px",
                  height:"60px",
                  background: highlight ? "yellow" : dark ? "#444" : "#ddd",
                  display:"flex",
                  alignItems:"center",
                  justifyContent:"center",
                  cursor:"pointer"
                }}
              >

                {cell==="r" && <div style={{width:40,height:40,background:"red",borderRadius:"50%"}}/>}
                {cell==="b" && <div style={{width:40,height:40,background:"black",borderRadius:"50%"}}/>}
                {cell==="R" && <div style={{width:40,height:40,background:"red",borderRadius:"50%",border:"4px solid gold"}}/>}
                {cell==="B" && <div style={{width:40,height:40,background:"black",borderRadius:"50%",border:"4px solid gold"}}/>}

              </div>
            )
          })
        )}

      </div>

    </div>
  )
}