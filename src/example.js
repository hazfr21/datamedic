// Built from examples/store_orders.csv. Keep the example available offline.
const sampleCSV = `Order ID,City,Category,Units,Total (RM),Order date,Payment
MY-4901,Kuala Lumpur,Stationery,1,30.00,2026-03-01,Card
MY-4902,Shah Alam,,6,67.80,2026-03-01,Cash
MY-4903,Kuching,Apparel,5,105.60,2026-03-01,E-wallet
MY-4904,Penang,Books,4,143.40,2026-03-02,Card
MY-4905, Ipoh ,Electronics,3,181.20,2026-03-02,Cash
MY-4906,Johor Bahru,Stationery,2,219.00,2026-03-02,E-wallet
MY-4907,Melaka,Home,1,66.80,2026-03-03,Card
MY-4907,Melaka,Home,1,66.80,2026-03-03,Card
MY-4909,Shah Alam,Books,5,142.40,2026-03-03,E-wallet
MY-4910,Kuching,Electronics,4,180.20,2026-03-04,Card
MY-4911,Penang,Stationery,3,218.00,2026-03-04,Cash
MY-4912,Ipoh,Home,2,912.00,2026-03-04,E-wallet
MY-4913,Johor Bahru,Apparel,1,103.60,2026-03-05,Card
MY-4914,Melaka,Books,6,141.40,2026-03-05,Cash
MY-4915,Kuala Lumpur,Electronics,5,179.20,2026-03-05,E-wallet
MY-4916,Shah Alam,Stationery,4,217.00,2026-03-06,Card
MY-4917,Kuching,Home,3,64.80,2026-03-06,Cash
MY-4918,Penang,Apparel,2,102.60,2026-03-06,E-wallet
MY-4919,Ipoh,Books,1,140.40,15/04/2026,Card
MY-4920,Johor Bahru,Electronics,6,178.20,2026-03-07,Cash
MY-4921,Melaka,Stationery,5,216.00,2026-03-07,E-wallet
MY-4922,,Home,4,63.80,2026-03-08,Card
MY-4923,Shah Alam,Apparel,3,101.60,2026-03-08,Cash
MY-4924,Kuching,Books,2,139.40,2026-03-08,
MY-4925,Penang,Electronics,1,177.20,2026-03-09,Card
MY-4926,Ipoh,Stationery,6,215.00,2026-03-09,Cash
MY-4927,Johor Bahru,Home,5,62.80,2026-03-09,E-wallet
MY-4928,Melaka,Apparel,4,100.60,2026-03-10,Card
MY-4929,Kuala Lumpur,Books,3,138.40,2026-03-10,Cash
MY-4930,Shah Alam,Electronics,2,176.20,2026-03-10,E-wallet
MY-4931,Kuching,Stationery,1,214.00,2026-03-11,Card
MY-4932,Penang,Home,6,61.80,2026-03-11,Cash
MY-4933,Ipoh,Apparel,5,99.60,2026-03-11,E-wallet
MY-4934,Johor Bahru,Books,4,137.40,2026-03-12,Card
MY-4935,Melaka,Electronics,3,175.20,2026-03-12,Cash
MY-4935,Melaka,Electronics,3,175.20,2026-03-12,Cash
MY-4937,Shah Alam,Home,1,60.80,2026-03-13,Card
MY-4938,Kuching,Apparel,6,98.60,2026-03-13,Cash
MY-4939,Penang,Books,5,136.40,2026-03-13,E-wallet
MY-4940,Ipoh,Electronics,4,174.20,2026-03-14,Card
MY-4941,Johor Bahru,Stationery,3,212.00,2026-03-14,Cash
MY-4942,Melaka,Home,2,59.80,2026-03-14,E-wallet
MY-4943, Kuala Lumpur ,Apparel,1,97.60,2026-03-15,Card
MY-4944,Shah Alam,Books,6,135.40,2026-03-15,Cash
MY-4945,Kuching,Electronics,5,173.20,2026-03-15,E-wallet
MY-4946,Penang,Stationery,4,211.00,2026-03-16,Card
MY-4947,Ipoh,Home,3,58.80,2026-03-16,Cash
MY-4948,Johor Bahru,Apparel,2,96.60,2026-03-16,E-wallet
MY-4949,Melaka,Books,1,134.40,2026-03-17,Card
MY-4950,Kuala Lumpur,,6,172.20,2026-03-17,Cash
MY-4951,Shah Alam,Stationery,5,210.00,2026-03-17,E-wallet
MY-4952,Kuching,Home,4,57.80,2026-03-18,Card
MY-4953,Penang,Apparel,3,95.60,2026-03-18,Cash
MY-4954,Ipoh,Books,2,133.40,2026-03-18,E-wallet
MY-4955,Johor Bahru,Electronics,1,998.00,2026-03-19,Card
MY-4956,Melaka,Stationery,6,209.00,2026-03-19,Cash
MY-4957,Kuala Lumpur,Home,5,56.80,2026-03-19,E-wallet
MY-4958,Shah Alam,Apparel,4,94.60,2026-03-20,Card
MY-4959,Kuching,Books,3,132.40,2026-03-20,Cash
MY-4960,Penang,Electronics,2,170.20,2026-03-20,E-wallet
MY-4961,Ipoh,Stationery,1,208.00,2026-03-21,Card
MY-4962,Johor Bahru,Home,6,55.80,2026-03-21,Cash
MY-4963,Melaka,Apparel,5,93.60,2026-03-21,E-wallet
MY-4963,Melaka,Apparel,5,93.60,2026-03-21,E-wallet
MY-4965,Shah Alam,Electronics,3,169.20,2026-03-22,Cash
MY-4966,Kuching,Stationery,2,207.00,2026-03-22,E-wallet
MY-4967, Penang ,Home,1,54.80,2026-03-23,Card
MY-4968,Ipoh,Apparel,6,92.60,2026-03-23,Cash
MY-4969,Johor Bahru,Books,5,130.40,2026-03-23,E-wallet
MY-4970,Melaka,Electronics,4,168.20,2026-03-24,Card
MY-4971,Kuala Lumpur,Stationery,3,206.00,2026-03-24,Cash
MY-4972,Shah Alam,Home,2,53.80,2026-03-24,
MY-4973,Kuching,Apparel,1,91.60,2026-03-25,Card
MY-4974,Penang,Books,6,129.40,2026-03-25,Cash
MY-4975,Ipoh,Electronics,5,167.20,2026-03-25,E-wallet
MY-4976,Johor Bahru,Stationery,4,205.00,2026-03-26,Card
MY-4977,Melaka,Home,3,52.80,15/04/2026,Cash
MY-4978,Kuala Lumpur,Apparel,2,90.60,2026-03-26,E-wallet
MY-4979,Shah Alam,Books,1,128.40,2026-03-27,Card
MY-4980,Kuching,Electronics,6,166.20,2026-03-27,Cash
MY-4981,Penang,Stationery,5,204.00,2026-03-27,E-wallet
MY-4982,Ipoh,Home,4,51.80,2026-03-28,Card
MY-4983,Johor Bahru,,3,89.60,2026-03-28,Cash
MY-4984,Melaka,Books,2,127.40,2026-03-28,E-wallet
MY-4985,Kuala Lumpur,Electronics,1,165.20,2026-03-29,Card
MY-4986,Shah Alam,Stationery,6,203.00,2026-03-29,Cash
MY-4987,Kuching,Home,5,50.80,2026-03-29,E-wallet
MY-4988,Penang,Apparel,4,88.60,2026-03-30,Card
MY-4989,Ipoh,Books,3,126.40,2026-03-30,Cash
MY-4990,Johor Bahru,Electronics,2,164.20,2026-03-30,E-wallet
MY-4991,Melaka,Stationery,1,202.00,2026-03-31,Card
MY-4992,Kuala Lumpur,Home,6,49.80,2026-03-31,Cash
MY-4993,Shah Alam,Apparel,5,87.60,2026-03-31,E-wallet
MY-4994,Kuching,Books,4,125.40,2026-04-01,Card
MY-4995,Penang,Electronics,3,163.20,2026-04-01,Cash
MY-4996,Ipoh,Stationery,2,1080.00,2026-04-01,E-wallet
MY-4997,Johor Bahru,Home,1,48.80,2026-04-02,Card
MY-4998,Melaka,Apparel,6,86.60,2026-04-02,Cash
MY-4999,Kuala Lumpur,Books,5,124.40,2026-04-02,E-wallet
MY-5000,Shah Alam,Electronics,4,162.20,2026-04-03,Card
MY-5001,Kuching,Stationery,3,200.00,2026-04-03,Cash
MY-5002,Penang,Home,2,47.80,2026-04-03,E-wallet
MY-5002,Penang,Home,2,47.80,2026-04-03,E-wallet
MY-5004,Johor Bahru,Books,6,123.40,2026-04-04,Cash
MY-5005,Melaka,Electronics,5,161.20,2026-04-04,
MY-5006,Kuala Lumpur,Stationery,4,199.00,2026-04-05,Card
MY-5007,Shah Alam,Home,3,46.80,2026-04-05,Cash
MY-5008,Kuching,Apparel,2,84.60,2026-04-05,E-wallet
MY-5009,Penang,Books,1,122.40,2026-04-06,Card
MY-5010,Ipoh,Electronics,6,160.20,2026-04-06,Cash
MY-5011, Johor Bahru ,Stationery,5,198.00,2026-04-06,E-wallet
MY-5012,Melaka,Home,4,45.80,2026-04-07,Card
MY-5013,Kuala Lumpur,Apparel,3,83.60,2026-04-07,Cash
MY-5014,Shah Alam,Books,2,121.40,2026-04-07,E-wallet
MY-5015,Kuching,Electronics,1,159.20,2026-04-08,Card
MY-5016,Penang,Stationery,6,197.00,2026-04-08,Cash
MY-5017,Ipoh,Home,5,44.80,2026-04-08,E-wallet
MY-5018,Johor Bahru,Apparel,4,82.60,2026-04-09,Card
MY-5019,Melaka,Books,3,120.40,2026-04-09,Cash
MY-5020,Kuala Lumpur,Electronics,2,158.20,2026-04-09,E-wallet
MY-5021,Shah Alam,Stationery,1,196.00,15/04/2026,Card
MY-5022,Kuching,Home,6,43.80,2026-04-10,Cash
MY-5023,Penang,Apparel,5,81.60,2026-04-10,E-wallet
MY-5024,Ipoh,Books,4,119.40,2026-04-11,Card
MY-5025,Johor Bahru,Electronics,3,157.20,2026-04-11,Cash
MY-5026,Melaka,Stationery,2,195.00,2026-04-11,E-wallet
MY-5027,Kuala Lumpur,Home,1,42.80,2026-04-12,Card
MY-5028,Shah Alam,Apparel,6,80.60,2026-04-12,Cash
MY-5028,Shah Alam,Apparel,6,80.60,2026-04-12,Cash
MY-5030,Penang,Electronics,4,156.20,2026-04-13,Card
MY-5031,Ipoh,Stationery,3,194.00,2026-04-13,Cash
MY-5032, Johor Bahru ,Home,2,41.80,2026-04-13,E-wallet
MY-5033,Melaka,Apparel,1,79.60,2026-04-14,Card
MY-5034,Kuala Lumpur,Books,6,117.40,2026-04-14,Cash
MY-5035,Shah Alam,Electronics,5,155.20,2026-04-14,E-wallet
MY-5036,Kuching,Stationery,4,193.00,2026-04-15,Card
MY-5037,Penang,Home,3,40.80,2026-04-15,Cash
MY-5038,Ipoh,Apparel,2,78.60,2026-04-15,E-wallet
MY-5039,Johor Bahru,Books,1,116.40,2026-04-16,Card
MY-5040,Melaka,Electronics,6,154.20,2026-04-16,Cash
MY-5041,Kuala Lumpur,Stationery,5,192.00,2026-04-16,E-wallet
MY-5042,Shah Alam,Home,4,39.80,2026-04-17,Card
MY-5043,Kuching,Apparel,3,77.60,2026-04-17,Cash
MY-5044,Penang,Books,2,115.40,2026-04-17,
MY-5045,Ipoh,Electronics,1,153.20,2026-04-18,Card
MY-5046,Johor Bahru,Stationery,6,191.00,2026-04-18,Cash
MY-5047,Melaka,Home,5,38.80,2026-04-18,E-wallet
MY-5047,Melaka,Home,5,38.80,2026-04-18,E-wallet
MY-5049,Shah Alam,Books,3,114.40,2026-04-19,Cash
MY-5050,Kuching,Electronics,2,152.20,2026-04-19,E-wallet
MY-5051,Penang,Stationery,1,190.00,2026-04-20,Card
MY-5052,Ipoh,Home,6,37.80,2026-04-20,Cash
MY-5053,Johor Bahru,Apparel,5,75.60,2026-04-20,E-wallet
MY-5054,Melaka,Books,4,113.40,2026-04-21,Card
MY-5055,Kuala Lumpur,Electronics,3,151.20,2026-04-21,Cash
MY-5056,Shah Alam,Stationery,2,189.00,2026-04-21,E-wallet
MY-5057,Kuching,Home,1,36.80,2026-04-22,Card
MY-5058,Penang,Apparel,6,74.60,2026-04-22,Cash
MY-5059, Ipoh ,Books,5,112.40,2026-04-22,E-wallet
MY-5060,Johor Bahru,Electronics,4,150.20,2026-04-23,Card
MY-5061,Melaka,Stationery,3,188.00,2026-04-23,Cash
MY-5062,Kuala Lumpur,Home,2,35.80,2026-04-23,E-wallet
MY-5063,Shah Alam,Apparel,1,73.60,2026-04-24,Card
MY-5064,Kuching,Books,6,111.40,2026-04-24,Cash
MY-5065,Penang,Electronics,5,149.20,2026-04-24,E-wallet
MY-5066,Ipoh,Stationery,4,1220.00,2026-04-25,Card
MY-5067,Johor Bahru,Home,3,34.80,2026-04-25,Cash
MY-5068,Melaka,Apparel,2,72.60,2026-04-25,E-wallet
MY-5069,Kuala Lumpur,Books,1,110.40,2026-04-26,Card
MY-5070,Shah Alam,Electronics,6,148.20,2026-04-26,Cash
MY-5071,Kuching,Stationery,5,186.00,2026-04-26,E-wallet
MY-5072,,Home,4,33.80,2026-04-27,Card
MY-5073,Ipoh,Apparel,3,71.60,2026-04-27,Cash
MY-5074,Johor Bahru,Books,2,109.40,2026-04-27,E-wallet
MY-5075,Melaka,Electronics,1,147.20,2026-04-28,Card
MY-5076,Kuala Lumpur,Stationery,6,185.00,2026-04-28,Cash
MY-5077,Shah Alam,Home,5,32.80,2026-04-28,E-wallet
MY-5078,Kuching,Apparel,4,70.60,2026-04-29,Card
MY-5079,Penang,Books,3,108.40,2026-04-29,Cash
MY-5080, Ipoh ,Electronics,2,146.20,2026-04-29,E-wallet
`;
