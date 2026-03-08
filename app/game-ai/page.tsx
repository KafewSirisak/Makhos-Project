"use client"
import { useState } from "react"

export default function GameAI(){

const createBoard = () => {
  const board = []

  for(let row=0; row<8; row++){
    const line = []
    for(let col=0; col<8; col++){

      if((row+col)%2===1 && row<2){
        line.push("b") // black
      }
      else if((row+col)%2===1 && row>5){
        line.push("r") // red
      }
      else{
        line.push(null)
      }

    }
    board.push(line)
  }

  return board
}

const [board,setBoard] = useState(createBoard())
const [selected,setSelected] = useState(null)
const [turn,setTurn] = useState("r")

function handleClick(row,col){

  const piece = board[row][col]

  // เลือกหมาก
  if(piece && piece===turn){
    setSelected({row,col})
    return
  }

  // เดินหมาก
  if(selected){

    const newBoard = board.map(r=>[...r])

    const sr = selected.row
    const sc = selected.col

    const dr = row
    const dc = col

    const dir = turn==="r" ? -1 : 1

    // เดินธรรมดา
    if(dr===sr+dir && Math.abs(dc-sc)===1 && !piece){

      newBoard[dr][dc] = turn
      newBoard[sr][sc] = null

      setBoard(newBoard)
      setSelected(null)
      setTurn(turn==="r"?"b":"r")
    }

    // กินหมาก
    if(dr===sr+dir*2 && Math.abs(dc-sc)===2){

      const midr = (sr+dr)/2
      const midc = (sc+dc)/2

      const enemy = board[midr][midc]

      if(enemy && enemy!==turn && !piece){

        newBoard[dr][dc] = turn
        newBoard[sr][sc] = null
        newBoard[midr][midc] = null

        setBoard(newBoard)
        setSelected(null)
        setTurn(turn==="r"?"b":"r")
      }
    }

  }

}

return(

<div className="game-container">

<h1>Thai Checkers</h1>

<div className="board">

{board.map((row,r)=>

row.map((cell,c)=>{

const isDark = (r+c)%2===1

return(

<div
key={`${r}-${c}`}
className={`square ${isDark?"dark":"light"}`}
onClick={()=>handleClick(r,c)}
>

{cell==="r" && <div className="piece red"></div>}
{cell==="b" && <div className="piece black"></div>}

</div>
)

})

)}

</div>

</div>

)}

