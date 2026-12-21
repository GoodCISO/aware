const express=require("express"),fs=require("fs"),path=require("path"),os=require("os");
const router=express.Router();
const file=process.env.AWARE_DIARY_FILE||path.join(os.homedir(),".aware/data/diary.jsonl");
function entries(){try{return fs.readFileSync(file,"utf8").split("\n").filter(Boolean).map(l=>JSON.parse(l))}catch{return[]}}
router.get("/entries",(req,res)=>{const limit=Math.min(200,Math.max(1,parseInt(req.query.limit)||200));const all=entries();res.json({entries:all.slice(-limit).reverse(),total:all.length,source:all.length?"diary.jsonl":"no diary producer records yet"})});
router.get("/entries/:id",(req,res)=>{const e=entries().find(x=>String(x.id)===req.params.id);e?res.json(e):res.status(404).json({error:"not found"})});
module.exports=router;
