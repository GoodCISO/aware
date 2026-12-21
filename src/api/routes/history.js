const express=require("express"),fs=require("fs"),path=require("path"),os=require("os");
const router=express.Router();
router.get("/",(req,res)=>{const f=path.join(os.homedir(),".aware/data/history-summary.json");try{res.json(JSON.parse(fs.readFileSync(f,"utf8")))}catch{res.json({available:false,note:"history summary not generated"})}});
module.exports=router;
