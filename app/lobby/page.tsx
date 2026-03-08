"use client"

import { useRouter } from "next/navigation"

export default function Lobby(){

const router = useRouter()

return(

<div className="checker-bg">

<div className="login-card">

<h1 style={{textAlign:"center"}}>
♟ Checkers Online
</h1>

<button
className="menu-button"
onClick={()=>router.push("/game-online")}
>
Play Online
</button>

<button
className="menu-button"
onClick={()=>router.push("/game-ai")}
>
Play vs AI
</button>

<button
className="menu-button"
onClick={()=>router.push("/ranking")}
>
Ranking
</button>

<button
className="menu-button"
onClick={()=>router.push("/history")}
>
Match History
</button>

<button
className="menu-button"
onClick={()=>router.push("/profile")}
>
Profile
</button>

<button
className="menu-button"
onClick={()=>router.push("/login")}
>
Logout
</button>

</div>

</div>

)

}
